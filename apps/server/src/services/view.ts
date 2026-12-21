import { proposalList } from "./proposals";
import { ownPicture } from "./preview";
import { pollsView } from "./polls";
import { agentOnPlan } from "./agent-links";
import { blockedCount, feedKey } from "./plan-lock";
import { eq, inArray } from "drizzle-orm";
import { dayStats, isMadeUpName, rankDays, todayIn, type DayStat, runStats } from "@timefinder/shared";
import { accounts, notes, participants, responses } from "../db/schema";
import type { Actor, Services } from "./context";
import { chosenEnd, planFeatures, getPlanDates, isClosed, type PlanRow } from "./plans";
import { editableIds, publicParticipant } from "./participants";
import { itemsView } from "./items";
import { carpoolView } from "./carpool";
import { planPoint } from "./postcodes";

export function loadPeople(s: Services, planId: string) {
  return s.db.select().from(participants).where(eq(participants.planId, planId)).orderBy(participants.createdAt).all();
}

export function loadResponses(s: Services, ids: string[]) {
  if (!ids.length) return [];
  return s.db.select().from(responses).where(inArray(responses.participantId, ids)).all();
}

export function planStats(s: Services, plan: PlanRow) {
  const dates = getPlanDates(s, plan.id);
  const people = loadPeople(s, plan.id);
  const rs = loadResponses(s, people.map((p) => p.id));
  const stats = dayStats(
    dates,
    people.map((p) => ({ id: p.id, name: p.name, must_come: p.mustCome })),
    rs.map((r) => ({ participant_id: r.participantId, date: r.date, state: r.state, from: r.fromTime, to: r.toTime })),
    { free: plan.wFree, maybe: plan.wMaybe },
    plan.minPeople,
  );
  // A48: what gets ranked. Single days, or every run of days for a longer event.
  const choices = plan.lengthDays === 1 ? stats
    : runStats(stats, plan.lengthDays, { weights: { free: plan.wFree, maybe: plan.wMaybe }, mustCome: people.filter((p) => p.mustCome).map((p) => p.id), minPeople: plan.minPeople, startOn: plan.startOn });
  return { dates, people, responses: rs, stats, choices };
}

function countsOnly(d: DayStat) {
  const { people: _p, ...rest } = d;
  return rest;
}

/** Everything the plan page needs, trimmed by what this actor may see. */
export function planView(s: Services, plan: PlanRow, actor: Actor) {
  const { dates, people, responses: rs, stats, choices } = planStats(s, plan);
  const canSeeAll = actor.admin || plan.showResults;
  const mine = new Set(editableIds(s, plan.id, actor));
  const nameOf = (id: string) => people.find((p) => p.id === id)?.stickerValue;
  const answered = new Set(rs.map((r) => r.participantId));
  const guests: string[] = plan.guests ? JSON.parse(plan.guests) : [];
  const joinedNames = new Set(people.map((p) => p.name.toLowerCase()));
  const top = rankDays(choices, { limit: 5 }).filter((d) => d.free + d.maybe > 0);
  const loc = planPoint(s, plan);
  const noteRows = s.db.select().from(notes).where(eq(notes.planId, plan.id)).orderBy(notes.createdAt).all();

  return {
    admin: actor.admin,
    me: {
      participant_ids: actor.deviceParticipantIds,
      editable_ids: [...mine],
      // A11: whether a free account is signed in, and which of my spots are saved to it.
      signed_in: !!actor.accountId,
      // A41: the name a signed-in person joins with. Null when signed out, or never asked.
      name: accountName(s, actor),
      // A38: null unless this account has its own agent link turned on.
      agent: actor.accountId ? agentOnPlan(s, actor.accountId, plan.id) : null,
      saved_ids: actor.accountId ? people.filter((p) => p.accountId === actor.accountId).map((p) => p.id) : [],
    },
    plan: {
      slug: plan.slug,
      title: plan.title,
      note: plan.note,
      location_name: plan.locationName,
      location_address: plan.locationAddress,
      location_point: loc ? { lat: loc.lat, lon: loc.lon } : null,
      location_pinned: plan.locationLat !== null && plan.locationLon !== null,
      features: planFeatures(plan),
      has_password: !!plan.passwordHash,
      preview: plan.preview,
      preview_url: actor.admin ? ownPicture(s, plan) : null,
      feed_key: feedKey(s, plan),
      removed_people: actor.admin ? blockedCount(s, plan.id) : 0,
      tz: plan.tz,
      today: todayIn(plan.tz, s.now()),
      dates,
      w_free: plan.wFree,
      w_maybe: plan.wMaybe,
      min_people: plan.minPeople,
      show_results: plan.showResults,
      close_on: plan.closeAt,
      closed: isClosed(s, plan),
      chosen_date: plan.chosenDate,
      chosen_end: chosenEnd(plan),
      length_days: plan.lengthDays,
      start_on: plan.startOn,
      lock_joins: plan.lockJoins,
      lock_edits: plan.lockEdits,
      guests_waiting: guests.filter((g) => !joinedNames.has(g.toLowerCase())),
      updated_at: plan.updatedAt,
    },
    participants: people.map((p) => {
      const pub = publicParticipant(p, nameOf);
      // A14: "getting there on my own" is discreet: only the person and the organiser see who chose it.
      if (pub.ride === "own_way" && !actor.admin && !mine.has(p.id)) pub.ride = null;
      return { ...pub, answered: answered.has(p.id) };
    }),
    responses: rs
      .filter((r) => canSeeAll || mine.has(r.participantId))
      .map((r) => ({ participant_id: r.participantId, date: r.date, state: r.state, note: r.note, from: r.fromTime, to: r.toTime, updated_at: r.updatedAt })),
    overview: canSeeAll ? top : top.map(countsOnly),
    days: canSeeAll ? stats : stats.map(countsOnly),
    // A48: the runs of days to choose from. Null for a one-day event, where `days` is the list.
    runs: plan.lengthDays === 1 ? null : canSeeAll ? choices : choices.map(countsOnly),
    notes: noteRows.map((n) => ({ id: n.id, participant_id: n.participantId, date: n.date, text: n.text, colour: n.colour, created_at: n.createdAt })),
    items: itemsView(s, plan),
    carpool: carpoolView(s, plan, people, canSeeAll),
    proposals: proposalList(s, plan, canSeeAll, mine),
    polls: pollsView(s, plan, canSeeAll, mine),
  };
}

function accountName(s: Services, actor: Actor): string | null {
  const name = actor.accountId ? s.db.select({ n: accounts.displayName }).from(accounts).where(eq(accounts.id, actor.accountId)).get()?.n : undefined;
  return name && !isMadeUpName(name) ? name : null;
}
