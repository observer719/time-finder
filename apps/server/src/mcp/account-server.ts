import { isMadeUpName } from "@timefinder/shared";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Join, LIMITS, MAX_PLAN_DAYS, PatchParticipant, PutResponses, SLUG_LENGTH, Unlock } from "@timefinder/shared";
import { z } from "zod";
import { AppError, forbidden, invalid, notFound } from "../lib/errors";
import { agentActor, assertAgentCanOpen, assertAgentCanWrite, joinAsAccount, myEvents, rememberPassword, type AgentAccount } from "../services/agent-links";
import type { Actor, Services } from "../services/context";
import { pledge } from "../services/items";
import { getParticipant, patchParticipant } from "../services/participants";
import { checkPassword } from "../services/plan-lock";
import { chosenEnd, getPlanBySlug, planLinks, type PlanRow } from "../services/plans";
import { setDaysFor } from "../services/responses";
import { votePoll } from "../services/polls";
import { planView } from "../services/view";
import { Day, GUEST_TEXT, planTools, register, Time, type ToolDef } from "./server";

const SLUG = new RegExp(`^(?:https?://\\S+/p/)?(?:[a-z0-9-]+-)?([0-9A-Za-z]{${SLUG_LENGTH}})(?:[/?#]\\S*)?$`);
const Event = z.string().trim().min(1).max(300).describe("The event's link or code, from list_my_events or an invitation");
const Days = z.array(z.object({ day: Day, answer: z.enum(["free", "maybe", "busy"]), from: Time.optional(), to: Time.optional(), note: z.string().max(LIMITS.dayNote).optional() })).min(1).max(MAX_PLAN_DAYS);
const READ_ONLY = "Only works once the person has turned on \"Let my AI agent make changes\" for this event.";
/** set_response records days for other people, which a personal agent shouldn't do. */
const SHARED = ["get_plan", "best_days", "who_is_missing", "bring_list", "polls", "carpool", "update_plan", "choose_day", "add_item"];
const ORGANISER_ONLY = ["update_plan", "choose_day"];

const toList = (days: z.infer<typeof Days>) => PutResponses.parse(days.map((d) => ({ date: d.day, state: d.answer, note: d.note, from: d.from, to: d.to })));

/** Tools for one person's own agent (A38). It has that person's rights and no more, and nothing here deletes. */
export function accountServer(s: Services, who: AgentAccount, limit: (key: string, rule: { limit: number; windowMs: number }) => void) {
  const server = new McpServer({ name: "time-finder", version: "1.0.0" }, {
    instructions: `Tools for one person's own events. Start with list_my_events. Every event is read-only until the person turns on "Let my AI agent make changes" on its page, once per event. If a change is refused, pass on the link in the message. Check with the person before joining or changing anything. ${GUEST_TEXT}`,
  });
  const add = <T extends z.ZodRawShape>(name: string, read: boolean, description: string, input: T, run: (a: z.infer<z.ZodObject<T>>) => unknown) =>
    register(server, { name, scope: read ? "plans:read" : "account:write", description, input, run });

  const find = (ref: string): { plan: PlanRow; actor: Actor } => {
    const slug = SLUG.exec(ref.trim())?.[1];
    if (!slug) throw invalid("That isn't an event link or code");
    const plan = getPlanBySlug(s, slug);
    return { plan, actor: agentActor(s, who, plan) };
  };
  /** Only the person's own events, so a link alone doesn't let an agent read one it hasn't joined. */
  const mine = (ref: string, write: boolean) => {
    const at = find(ref);
    assertAgentCanOpen(s, at.plan, at.actor);
    if (!at.actor.admin && !at.actor.deviceParticipantIds.length) throw new AppError(403, "forbidden", "You haven't joined this event yet. Use join_event first.");
    if (write) assertAgentCanWrite(s, who.accountId, at.plan);
    return at;
  };
  const me = (a: Actor) => {
    if (!a.deviceParticipantIds[0]) throw invalid("You organise this event but haven't added yourself. Use join_event first.");
    return a.deviceParticipantIds[0];
  };
  const saveDays = (plan: PlanRow, days: z.infer<typeof Days>) => {
    const actor = agentActor(s, who, plan);
    setDaysFor(s, plan, { id: me(actor) }, toList(days), actor);
  };

  add("list_my_events", true, "The person's events: ones they organise and ones they've joined. Start here.", {}, () =>
    myEvents(s, who.accountId).map((e) => {
      const base = { event: e.plan.slug, link: planLinks(s, e.plan).public, organiser: e.organiser, joined: e.joined, changes_allowed: e.canWrite };
      try {
        assertAgentCanOpen(s, e.plan, agentActor(s, who, e.plan));
      } catch {
        return { ...base, title: null, needs_password: true };
      }
      return { ...base, title: e.plan.title, chosen_day: e.plan.chosenDate, chosen_last_day: chosenEnd(e.plan), needs_password: false };
    }));

  // The same tools an event's own link has. The definitions are looked up again for each call, with that event and this person's rights.
  for (const d of planTools(s, null as never, null as never).filter((t) => SHARED.includes(t.name))) {
    const write = d.scope !== "plans:read", organiser = ORGANISER_ONLY.includes(d.name);
    register(server, {
      ...d,
      description: `${d.description}${organiser ? " Only for events the person organises." : ""}${write ? ` ${READ_ONLY}` : ""}`,
      input: { event: Event, ...d.input },
      run: ({ event, ...args }) => {
        const { plan, actor } = mine(event, false);
        // Before the read-only check, so nobody is sent to turn on a switch that wouldn't help.
        if (organiser && !actor.admin) throw forbidden("Only the organiser can do that");
        if (write) assertAgentCanWrite(s, who.accountId, plan);
        return (planTools(s, plan, actor).find((t) => t.name === d.name) as ToolDef).run(args);
      },
    });
  }

  add("join_event", false, "Add the person to an event from its link or code, and save their days if you have them. Also use it to enter the password of an event they're already on. Later changes need the person's OK on the event's page.", {
    event: Event, name: z.string().min(1).max(LIMITS.name).optional().describe("The name to show. Leave it out to use the name on their account."),
    password: z.string().min(1).max(100).optional().describe("Only if the event has one. Ask the person."), days: Days.optional(),
  }, async (a) => {
    limit(`join:${who.accountId}`, { limit: 30, windowMs: 3_600_000 });
    const { plan, actor } = find(a.event);
    if (a.password !== undefined && plan.passwordHash && !actor.admin) {
      limit(`unlock:${plan.id}:${who.accountId}`, { limit: 20, windowMs: 900_000 });
      await checkPassword(s, plan, Unlock.parse({ password: a.password }).password, actor);
      rememberPassword(s, who.accountId, plan);
    }
    assertAgentCanOpen(s, plan, actor);
    const days = a.days;
    if (actor.deviceParticipantIds.length) {
      if (!days) return { joined: true, already_joined: true };
      assertAgentCanWrite(s, who.accountId, plan);
      saveDays(plan, days);
      return { joined: true, already_joined: true, days_saved: days.length };
    }
    if (!a.name && isMadeUpName(who.displayName)) throw invalid("Ask the person what name to use, then join again with that name");
    joinAsAccount(s, plan, Join.parse({ name: a.name ?? who.displayName.slice(0, LIMITS.name) }), actor, () => { if (days) saveDays(plan, days); });
    return { joined: true, already_joined: false, days_saved: days?.length ?? 0, link: planLinks(s, plan).public };
  });

  add("set_my_days", false, `Save which days the person is free, maybe or busy. Days you leave out stay as they are. ${READ_ONLY}`, { event: Event, days: Days }, (a) => {
    saveDays(mine(a.event, true).plan, a.days);
    return { saved: a.days.length };
  });
  add("update_me", false, `Change how the person shows on an event: sticker, how they're getting there, seats, postcode, or that they can't make it at all. Only send what should change. ${READ_ONLY}`, {
    event: Event,
    sticker: z.object({ kind: z.enum(["initials", "emoji", "text"]), value: z.string().max(16).optional() }).optional(),
    ride: z.enum(["driving", "need_lift", "public_transport", "own_way"]).nullable().optional(),
    seats: z.number().int().min(1).max(7).nullable().optional().describe("Spare seats, if driving"),
    postcode: z.string().regex(/^\d{4}$/).nullable().optional().describe("Australian postcode only, never an address"),
    cant_make_it: z.boolean().optional(),
  }, (a) => {
    const { plan, actor } = mine(a.event, true);
    const { event: _event, cant_make_it: declined, ...rest } = a;
    const patch = PatchParticipant.parse(Object.fromEntries(Object.entries({ ...rest, declined }).filter(([, v]) => v !== undefined)));
    patchParticipant(s, plan, getParticipant(s, plan.id, me(actor)), patch, actor);
    return { saved: true };
  });
  add("bring_item", false, `Say the person is bringing something on the Group Bring List, or send quantity 0 if they no longer are. ${READ_ONLY}`, {
    event: Event, title: z.string().min(1).max(200).describe("The item's title from bring_list"), quantity: z.number().int().min(0).max(99).default(1),
  }, (a) => {
    const { plan, actor } = mine(a.event, true);
    const found = planView(s, plan, actor).items.filter((i) => i.title.toLowerCase() === a.title.trim().toLowerCase());
    if (!found.length) throw notFound("That isn't on the list. Use bring_list to see what is, or add_item to add it");
    pledge(s, plan, found[0].id, { qty: a.quantity, participant_id: me(actor) }, actor);
    return { bringing: a.quantity };
  });
  add("vote", false, `Vote in one of the event's polls, or change the person's vote. Use the wording from polls. For a ranked poll, give every option with the favourite first. ${READ_ONLY}`, {
    event: Event, question: z.string().min(1).max(200), choice: z.array(z.string().min(1).max(100)).min(1).max(12),
  }, (a) => {
    const { plan, actor } = mine(a.event, true);
    const same = (x: string, y: string) => x.trim().toLowerCase() === y.trim().toLowerCase();
    const found = planView(s, plan, actor).polls.filter((p) => same(p.question, a.question));
    if (!found.length) throw notFound("That poll isn't on this event. Use polls to see what is");
    const poll = found.find((p) => !p.closed) ?? found[0];
    votePoll(s, plan, poll.id, me(actor), a.choice.map((t) => {
      const o = poll.options.find((x) => same(x.text, t));
      if (!o) throw invalid("That isn't one of the poll's options. Use polls to see them");
      return o.id;
    }), actor);
    return { voted: true };
  });
  return server;
}
