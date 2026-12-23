import { propose, acceptProposal, removeProposal } from "../services/proposals";
import { listPictures, removePicture, savePicture } from "../services/preview";
import { createPoll, deletePoll, patchPoll, votePoll } from "../services/polls";
import { agentStatus, disableAgent, enableAgent, setAgentWrite } from "../services/agent-links";
import { assertCanOpen, feedKey, hashPassword, setPassword, unblockAll, unlock } from "../services/plan-lock";
import { Hono, type Context } from "hono";
import { z } from "zod";
import {
  ProposeTime, AddDates, SetDateRange, AddItem, AddNote, AdminLogin, CreatePlan, Day, EditLink, Hop, Join, Merge, PatchItem, PatchParticipant, PatchPlan,
  Pledge, Postcode, PutResponses, rankDays, todayIn, EnableAi, StatsQuery,
  AgentAccess, Sticker, CreatePoll, PatchPoll, PollVote, SetPassword, Unlock,
} from "@timefinder/shared";
import { distanceBetween } from "../services/distance";
import type { Services } from "../services/context";
import { AppError, forbidden, invalid, unauthorised } from "../lib/errors";
import { matchesHash, safeEqual, sha256 } from "../lib/crypto";
import { resolveActor } from "../auth/actor";
import { clearAdminSession, hasAdminSession, issueAdminSession } from "../auth/session";
import { setDeviceCookie } from "../auth/device";
import { clientIp, enforce, RATE_LIMITS, type RateLimiter } from "../middleware/rate-limit";
import * as plans from "../services/plans";
import * as people from "../services/participants";
import { putResponses } from "../services/responses";
import { addNote, deleteNote } from "../services/notes";
import { addItem, deleteItem, patchItem, pledge } from "../services/items";
import type { Place, Usage } from "../services/usage";
import { aiStatus, disableAi, enableAi } from "../services/mcp-links";
import { hopIn, leaveCar } from "../services/carpool";
import { planStats, planView } from "../services/view";
import { lookupPostcode, planPoint } from "../services/postcodes";
import { chosenDayIcs, planFeedIcs, csvCell } from "../lib/ics";
import {
  accountAuthenticationOptions, accountHome, accountIdFrom, accountRegistrationOptions, claimDeviceSpots, clearAccountSession,
  deleteAccount, deleteAccountPasskey, issueAccountSession, listAccountPasskeys, updateAccount, verifyAccountAuthentication,
  verifyAccountRegistration, isAdminAccount,
} from "../auth/account";
import { authenticationOptions, deletePasskey, listPasskeys, registrationOptions, verifyAuthentication, verifyRegistration } from "../auth/passkeys";

async function body<T extends z.ZodTypeAny>(c: Context, schema: T): Promise<z.infer<T>> {
  let raw: unknown = {};
  const text = await c.req.text();
  if (text.trim()) {
    try {
      raw = JSON.parse(text);
    } catch {
      throw invalid("Body must be JSON");
    }
  }
  const r = schema.safeParse(raw);
  if (!r.success) throw invalid(r.error.issues[0]?.message ?? "Check what you sent", r.error.issues.slice(0, 10).map((i) => ({ path: i.path.join("."), message: i.message })));
  return r.data;
}

const ok = (c: Context, data: unknown, status: 200 | 201 = 200) => c.json({ data, error: null }, status);

export function apiRoutes(s: Services, limiter: RateLimiter, usage: Usage, placeOf: (c: Context) => Place) {
  const api = new Hono();
  const ip = (c: Context) => clientIp(c, s.config.trustProxyHeader);
  const limit = (key: string, rule: { limit: number; windowMs: number }) => enforce(limiter, s.config.rateLimits, key, rule);

  const load = (c: Context) => {
    const plan = plans.getPlanBySlug(s, c.req.param("slug")!);
    const actor = resolveActor(c, s, plan);
    assertCanOpen(c, s, plan, actor);
    return { plan, actor };
  };
  const loadAdmin = (c: Context) => {
    const r = load(c);
    if (!r.actor.admin) throw forbidden("Only the organiser can do that");
    return r;
  };
  const requireOrganiser = (c: Context) => {
    if (!hasAdminSession(c, s)) throw unauthorised("Organiser sign-in needed");
  };

  // ---- organiser session ----
  api.get("/admin/session", (c) => ok(c, { admin: hasAdminSession(c, s), bootstrap: !!s.config.adminBootstrapToken, passkeys: listPasskeys(s).length }));
  api.post("/admin/session", async (c) => {
    limit(`admin:${ip(c)}`, RATE_LIMITS.adminLogin);
    const { token } = await body(c, AdminLogin);
    if (!s.config.adminBootstrapToken || !matchesHash(token, sha256(s.config.adminBootstrapToken))) throw unauthorised("That token didn't work");
    issueAdminSession(c, s);
    return ok(c, { admin: true });
  });
  api.get("/admin/stats", (c) => {
    requireOrganiser(c);
    const q = StatsQuery.safeParse(c.req.query());
    if (!q.success) throw invalid("Pick 7 or 30 days", q.error.issues);
    c.header("Cache-Control", "no-store");
    return ok(c, usage.report(Number(q.data.days)));
  });
  api.get("/admin/pictures", (c) => {
    requireOrganiser(c);
    return ok(c, listPictures(s));
  });
  api.delete("/admin/pictures/:id", (c) => {
    requireOrganiser(c);
    removePicture(s, c.req.param("id"), { admin: true, accountId: accountIdFrom(c, s), deviceParticipantIds: [], deviceToken: null });
    return ok(c, { removed: true });
  });
  api.get("/admin/passkeys", (c) => {
    requireOrganiser(c);
    return ok(c, listPasskeys(s));
  });
  api.post("/admin/passkeys/options", async (c) => {
    requireOrganiser(c);
    return ok(c, await registrationOptions(c, s));
  });
  api.post("/admin/passkeys", async (c) => {
    requireOrganiser(c);
    const { response, label } = await body(c, z.object({ response: z.any(), label: z.string().max(60).default("Passkey") }));
    return ok(c, await verifyRegistration(c, s, response, label), 201);
  });
  api.delete("/admin/passkeys/:id", (c) => {
    requireOrganiser(c);
    deletePasskey(s, c.req.param("id"));
    return ok(c, { deleted: true });
  });
  api.post("/admin/login/options", async (c) => {
    limit(`admin:${ip(c)}`, RATE_LIMITS.adminLogin);
    return ok(c, await authenticationOptions(c, s));
  });
  api.post("/admin/login", async (c) => {
    limit(`admin:${ip(c)}`, RATE_LIMITS.adminLogin);
    const { response } = await body(c, z.object({ response: z.any() }));
    await verifyAuthentication(c, s, response);
    issueAdminSession(c, s);
    return ok(c, { admin: true });
  });
  // A43: an organiser account's own passkey, asked for again here, so a signed-in browser alone is never enough.
  api.post("/admin/login/account", async (c) => {
    limit(`admin:${ip(c)}`, RATE_LIMITS.adminLogin);
    const { response } = await body(c, z.object({ response: z.any() }));
    const id = await verifyAccountAuthentication(c, s, response);
    if (!isAdminAccount(s, id)) throw forbidden("That account isn't a site organiser");
    issueAccountSession(c, s, id);
    issueAdminSession(c, s);
    return ok(c, { admin: true });
  });
  api.delete("/admin/session", (c) => {
    clearAdminSession(c, s);
    return ok(c, { admin: false });
  });

  // ---- free accounts (A11) ----
  const AccountName = Join.shape.name;
  const Email = z.string().trim().toLowerCase().email("That email doesn't look right").max(200);
  const needAccount = (c: Context) => {
    const id = accountIdFrom(c, s);
    if (!id) throw unauthorised("Sign in to your account first");
    return id;
  };
  api.get("/account", (c) => {
    const id = accountIdFrom(c, s);
    if (!id) return ok(c, { account: null, joined: [], plans: [] });
    return ok(c, { ...accountHome(s, id), plans: plans.listPlans(s, null, id) });
  });
  // Step 1 of making an account (or adding a passkey to yours): get passkey options.
  // ---- The account's own AI agent (A38) ----
  api.get("/account/agent", (c) => ok(c, agentStatus(s, needAccount(c))));
  api.post("/account/agent", (c) => {
    const id = needAccount(c);
    limit(`agent:${id}`, { limit: 20, windowMs: 3_600_000 });
    return ok(c, enableAgent(s, id), 201);
  });
  api.delete("/account/agent", (c) => {
    const id = needAccount(c);
    disableAgent(s, id);
    return ok(c, agentStatus(s, id));
  });
  api.put("/plans/:slug/agent", async (c) => {
    const id = needAccount(c), { plan } = load(c);
    const { can_write } = await body(c, AgentAccess);
    setAgentWrite(s, id, plan, can_write);
    return ok(c, { can_write });
  });
  api.post("/account/register/options", async (c) => {
    limit(`acct:${ip(c)}`, RATE_LIMITS.adminLogin);
    const signedIn = accountIdFrom(c, s);
    const { display_name } = await body(c, z.object({ display_name: AccountName }));
    return ok(c, await accountRegistrationOptions(c, s, display_name, signedIn));
  });
  // Step 2: verify the passkey, create the account, sign in, and save this device's spots to it.
  api.post("/account/register", async (c) => {
    limit(`acct:${ip(c)}`, RATE_LIMITS.adminLogin);
    const signedIn = accountIdFrom(c, s);
    const input = await body(c, z.object({
      response: z.any(), account_id: z.string(), display_name: AccountName,
      email: Email.nullable().optional().or(z.literal("").transform(() => null)), label: z.string().max(60).optional(),
    }));
    const id = await verifyAccountRegistration(c, s, input.response, input, signedIn);
    issueAccountSession(c, s, id);
    const saved = claimDeviceSpots(c, s, id);
    return ok(c, { account_id: id, saved_spots: saved }, 201);
  });
  api.post("/account/login/options", async (c) => {
    limit(`acct:${ip(c)}`, RATE_LIMITS.adminLogin);
    return ok(c, await accountAuthenticationOptions(c, s));
  });
  api.post("/account/login", async (c) => {
    limit(`acct:${ip(c)}`, RATE_LIMITS.adminLogin);
    const { response } = await body(c, z.object({ response: z.any() }));
    const id = await verifyAccountAuthentication(c, s, response);
    issueAccountSession(c, s, id);
    return ok(c, { account_id: id, saved_spots: claimDeviceSpots(c, s, id) });
  });
  // Save this device's spots to the signed-in account (e.g. after joining a new plan).
  api.post("/account/claim", (c) => ok(c, { saved_spots: claimDeviceSpots(c, s, needAccount(c)) }));
  api.patch("/account", async (c) => {
    const id = needAccount(c);
    const input = await body(c, z.object({ preferred_sticker: Sticker.nullable().optional(), display_name: AccountName.optional(), email: Email.nullable().optional().or(z.literal("").transform(() => null)) }).strict());
    updateAccount(s, id, input);
    return ok(c, accountHome(s, id).account);
  });
  api.post("/account/logout", (c) => {
    clearAccountSession(c, s);
    return ok(c, { account: null });
  });
  api.delete("/account", (c) => {
    deleteAccount(s, needAccount(c));
    clearAccountSession(c, s);
    return ok(c, { deleted: true });
  });
  api.get("/account/passkeys", (c) => ok(c, listAccountPasskeys(s, needAccount(c))));
  api.delete("/account/passkeys/:id", (c) => {
    deleteAccountPasskey(s, needAccount(c), c.req.param("id"));
    return ok(c, { deleted: true });
  });

  // ---- plans ----
  api.post("/plans", async (c) => {
    const admin = hasAdminSession(c, s);
    const accountId = accountIdFrom(c, s);
    if (!admin && !accountId) throw unauthorised("Make a free account or sign in to create a plan");
    if (accountId && !admin) limit(`plan:${accountId}`, { limit: 30, windowMs: 86_400_000 });
    const input = await body(c, CreatePlan);
    const { password, ...rest } = input;
    const made = plans.createPlan(s, rest, { admin: true, accountId, deviceParticipantIds: [], deviceToken: null }, password ? await hashPassword(password) : null);
    if (!admin) usage.count("plan_created", placeOf(c));
    return ok(c, made, 201);
  });
  api.get("/plans", (c) => {
    if (hasAdminSession(c, s)) return ok(c, plans.listPlans(s));
    return ok(c, plans.listPlans(s, null, needAccount(c)));
  });
  api.get("/plans/:slug", (c) => {
    const { plan, actor } = load(c);
    c.header("ETag", `"${plan.updatedAt}"`);
    return ok(c, planView(s, plan, actor));
  });
  api.patch("/plans/:slug", async (c) => {
    const { plan, actor } = loadAdmin(c);
    const updated = plans.patchPlan(s, plan, await body(c, PatchPlan), actor, c.req.header("if-match"));
    return ok(c, { updated_at: updated.updatedAt, chosen_date: updated.chosenDate, chosen_end: plans.chosenEnd(updated) });
  });
  // The organiser's own link preview picture (A47), already 1200 x 630 from their browser.
  api.put("/plans/:slug/picture", async (c) => {
    const { plan, actor } = loadAdmin(c);
    limit(`picture:${plan.id}`, RATE_LIMITS.picture);
    if (c.req.header("content-type") !== "image/jpeg") throw invalid("Send the picture as a JPEG");
    return ok(c, { url: savePicture(s, plan, new Uint8Array(await c.req.arrayBuffer()), actor) });
  });
  api.delete("/plans/:slug", (c) => {
    const { plan, actor } = loadAdmin(c);
    plans.deletePlan(s, plan, actor);
    return ok(c, { deleted: true });
  });
  // ---- Password and removed people (A37) ----
  api.post("/plans/:slug/unlock", async (c) => {
    const plan = plans.getPlanBySlug(s, c.req.param("slug"));
    // Housemates share an address, so this leaves room for a group to get in together.
    limit(`unlock:${plan.id}:${ip(c)}`, { limit: 20, windowMs: 900_000 });
    await unlock(c, s, plan, (await body(c, Unlock)).password, resolveActor(c, s, plan));
    return ok(c, { unlocked: true });
  });
  api.put("/plans/:slug/password", async (c) => {
    const { plan, actor } = loadAdmin(c);
    const input = await body(c, SetPassword);
    await setPassword(s, plan, input.password, input.ask_everyone, actor);
    return ok(c, { has_password: input.password !== null });
  });
  api.delete("/plans/:slug/removed", (c) => {
    const { plan, actor } = loadAdmin(c);
    unblockAll(s, plan, actor);
    return ok(c, { removed_people: 0 });
  });

  // ---- Polls (A40) ----
  api.post("/plans/:slug/polls", async (c) => {
    const { plan, actor } = loadAdmin(c);
    return ok(c, createPoll(s, plan, await body(c, CreatePoll), actor), 201);
  });
  api.patch("/plans/:slug/polls/:id", async (c) => {
    const { plan, actor } = loadAdmin(c);
    patchPoll(s, plan, c.req.param("id"), await body(c, PatchPoll), actor);
    return ok(c, { saved: true });
  });
  api.delete("/plans/:slug/polls/:id", (c) => {
    const { plan, actor } = loadAdmin(c);
    deletePoll(s, plan, c.req.param("id"), actor);
    return ok(c, { deleted: true });
  });
  api.put("/plans/:slug/polls/:id/vote", async (c) => {
    const { plan, actor } = load(c);
    const v = await body(c, PollVote);
    votePoll(s, plan, c.req.param("id"), v.participant_id, v.choice, actor);
    return ok(c, { saved: true });
  });

  api.post("/plans/:slug/proposals", async (c) => {
    const input = await body(c, ProposeTime);
    const { plan, actor } = load(c);
    return ok(c, propose(s, plan, actor, input), 201);
  });
  api.post("/plans/:slug/proposals/:id/accept", (c) => {
    const { plan, actor } = loadAdmin(c);
    acceptProposal(s, plan, actor, c.req.param("id"));
    return ok(c, { accepted: true });
  });
  api.delete("/plans/:slug/proposals/:id", (c) => {
    const { plan, actor } = load(c);
    removeProposal(s, plan, actor, c.req.param("id"));
    return ok(c, { removed: true });
  });

  api.post("/plans/:slug/dates", async (c) => {
    const { plan, actor } = loadAdmin(c);
    return ok(c, { dates: plans.addDates(s, plan, (await body(c, AddDates)).dates, actor) });
  });
  api.put("/plans/:slug/dates", async (c) => {
    const { plan, actor } = loadAdmin(c);
    return ok(c, plans.setDateRange(s, plan, await body(c, SetDateRange), actor));
  });
  api.delete("/plans/:slug/dates/:date", (c) => {
    const { plan, actor } = loadAdmin(c);
    const d = Day.safeParse(c.req.param("date"));
    if (!d.success) throw invalid("Expected YYYY-MM-DD");
    plans.removeDate(s, plan, d.data, actor);
    return ok(c, { removed: d.data });
  });
  api.post("/plans/:slug/rotate", (c) => {
    const { plan, actor } = loadAdmin(c);
    return ok(c, plans.rotateSlug(s, plan, actor));
  });

  // ---- AI access (A26) ----
  api.get("/plans/:slug/mcp", (c) => ok(c, aiStatus(s, loadAdmin(c).plan)));
  api.post("/plans/:slug/mcp", async (c) => {
    const { plan, actor } = loadAdmin(c);
    c.header("Cache-Control", "no-store");
    return ok(c, enableAi(s, plan, (await body(c, EnableAi)).access === "edit", actor), 201);
  });
  api.delete("/plans/:slug/mcp", (c) => {
    const { plan, actor } = loadAdmin(c);
    disableAi(s, plan, actor);
    return ok(c, { enabled: false });
  });

  // ---- participants ----
  api.post("/plans/:slug/participants", async (c) => {
    limit(`join:${ip(c)}`, RATE_LIMITS.join);
    const { plan, actor } = load(c);
    const input = await body(c, Join);
    const r = people.joinPlan(s, plan, input, actor);
    if (!input.on_behalf) usage.count("join", placeOf(c));
    if (r.deviceToken) setDeviceCookie(c, s, plan.id, r.deviceToken);
    return ok(c, { participant: people.publicParticipant(r.participant, () => undefined), edit_link: r.edit_link, device_token: r.deviceToken ?? undefined }, 201);
  });
  api.post("/plans/:slug/participants/merge", async (c) => {
    const { plan, actor } = loadAdmin(c);
    const p = people.mergeParticipants(s, plan, await body(c, Merge), actor);
    return ok(c, people.publicParticipant(p, () => undefined));
  });
  api.patch("/plans/:slug/participants/:id", async (c) => {
    const { plan, actor } = load(c);
    const p = people.getParticipant(s, plan.id, c.req.param("id"));
    return ok(c, people.publicParticipant(people.patchParticipant(s, plan, p, await body(c, PatchParticipant), actor), () => undefined));
  });
  api.delete("/plans/:slug/participants/:id", (c) => {
    const { plan, actor } = load(c);
    const block = actor.admin && c.req.query("block") === "1";
    const all = people.deleteParticipant(s, plan, people.getParticipant(s, plan.id, c.req.param("id")), actor, block);
    return ok(c, { deleted: true, blocked: block && all });
  });
  api.put("/plans/:slug/participants/:id/responses", async (c) => {
    const { plan, actor } = load(c);
    limit(`save:${actor.deviceToken ? sha256(actor.deviceToken) : ip(c)}`, RATE_LIMITS.saveResponses);
    const p = people.getParticipant(s, plan.id, c.req.param("id"));
    const list = await body(c, PutResponses);
    return ok(c, putResponses(s, plan, p, list, actor, c.req.header("if-match")));
  });
  api.post("/plans/:slug/participants/:id/edit-link", async (c) => {
    const { plan, actor } = loadAdmin(c);
    await body(c, EditLink);
    return ok(c, people.issueEditLink(s, plan, people.getParticipant(s, plan.id, c.req.param("id")), actor));
  });

  // ---- carpool ----
  api.put("/plans/:slug/carpool/:driverId", async (c) => {
    const { plan, actor } = load(c);
    plans.requireFeature(plan, "transport");
    const { rider_id } = await body(c, Hop);
    hopIn(s, plan, c.req.param("driverId"), rider_id, actor);
    return ok(c, planView(s, plan, actor).carpool);
  });
  api.delete("/plans/:slug/carpool/:driverId/riders/:riderId", (c) => {
    const { plan, actor } = load(c);
    plans.requireFeature(plan, "transport");
    leaveCar(s, plan, c.req.param("driverId"), c.req.param("riderId"), actor);
    return ok(c, planView(s, plan, actor).carpool);
  });

  // ---- sticky notes ----
  api.post("/plans/:slug/notes", async (c) => {
    const { plan, actor } = load(c);
    const note = await body(c, AddNote);
    // Notes on a day belong to the calendar. Only general notes need the board (A28).
    if (!note.date) plans.requireFeature(plan, "board");
    return ok(c, addNote(s, plan, note, actor), 201);
  });
  api.delete("/plans/:slug/notes/:id", (c) => {
    const { plan, actor } = load(c);
    deleteNote(s, plan, c.req.param("id"), actor);
    return ok(c, { deleted: true });
  });

  // ---- bring lists ----
  api.post("/plans/:slug/items", async (c) => {
    const { plan, actor } = load(c);
    plans.requireFeature(plan, "bring_list");
    return ok(c, addItem(s, plan, await body(c, AddItem), actor), 201);
  });
  api.patch("/plans/:slug/items/:id", async (c) => {
    const { plan, actor } = load(c);
    plans.requireFeature(plan, "bring_list");
    return ok(c, patchItem(s, plan, c.req.param("id"), await body(c, PatchItem), actor));
  });
  api.delete("/plans/:slug/items/:id", (c) => {
    const { plan, actor } = load(c);
    plans.requireFeature(plan, "bring_list");
    deleteItem(s, plan, c.req.param("id"), actor);
    return ok(c, { deleted: true });
  });
  api.put("/plans/:slug/items/:id/pledge", async (c) => {
    const { plan, actor } = load(c);
    plans.requireFeature(plan, "bring_list");
    return ok(c, pledge(s, plan, c.req.param("id"), await body(c, Pledge), actor));
  });

  // ---- results ----
  api.get("/plans/:slug/best-days", (c) => {
    const { plan, actor } = load(c);
    if (!actor.admin && !plan.showResults) throw forbidden("The organiser is keeping results private");
    const q = c.req.query();
    const limitN = Math.min(Math.max(Number(q.limit ?? 5) || 5, 1), 120);
    const { choices, people: ps } = planStats(s, plan);
    const names = new Map(ps.map((p) => [p.id, p.name]));
    const ranked = rankDays(choices, {
      limit: limitN,
      min: q.min ? Number(q.min) : undefined,
      weekendsOnly: q.weekends === "1" || q.weekends === "true",
      fromDate: q.hide_past === "1" ? todayIn(plan.tz, s.now()) : undefined,
      mustComeOnly: q.must_come === "1",
    });
    return ok(c, ranked.map((d) => ({ ...d, names: Object.fromEntries(Object.entries(d.people).map(([k, ids]) => [k, ids.map((id) => names.get(id))])) })));
  });
  api.get("/plans/:slug/export.csv", (c) => {
    const { plan } = loadAdmin(c);
    const { dates, people: ps, responses: rs } = planStats(s, plan);
    const st = new Map(rs.map((r) => [`${r.participantId}|${r.date}`, r.state]));
    const rows = [["name", ...dates], ...ps.map((p) => [p.name, ...dates.map((d) => st.get(`${p.id}|${d}`) ?? "")])];
    c.header("Content-Type", "text/csv; charset=utf-8");
    c.header("Content-Disposition", `attachment; filename="timefinder-${plan.slug}.csv"`);
    return c.body(rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n");
  });
  // Distance estimate from a postcode to the plan's place (A9). Nothing is stored.
  api.get("/plans/:slug/distance", (c) => {
    const { plan } = load(c);
    plans.requireFeature(plan, "map");
    const pc = Postcode.safeParse(c.req.query("postcode") ?? "");
    if (!pc.success) throw invalid("Postcode must be 4 digits");
    const dest = planPoint(s, plan);
    if (!dest) throw new AppError(404, "not_found", "This plan has no place on the map yet");
    const from = lookupPostcode(s, pc.data);
    if (!from) throw new AppError(404, "not_found", "We don't know that postcode");
    return ok(c, { postcode: from.postcode, locality: from.locality, to: plan.locationName ?? dest.locality, ...distanceBetween(from, dest) });
  });
  // Live feed for "keep it synced" (A8). Anyone with the link can read it. With a password on, the link needs its key too (A37).
  api.get("/plans/:slug/calendar.ics", (c) => {
    const found = plans.getPlanBySlug(s, c.req.param("slug")), key = feedKey(s, found);
    const plan = key && safeEqual(c.req.query("key") ?? "", key) ? found : load(c).plan;
    plans.requireFeature(plan, "calendar");
    c.header("Content-Type", "text/calendar; charset=utf-8");
    c.header("Cache-Control", "no-cache");
    c.header("Content-Disposition", `inline; filename="timefinder.ics"`);
    return c.body(
      planFeedIcs({
        uid: plan.id, title: plan.title, date: plan.chosenDate, end: plans.chosenEnd(plan),
        location: [plan.locationName, plan.locationAddress].filter(Boolean).join(", ") || null,
        note: plan.note, url: plans.planLinks(s, plan).public, stamp: s.now(), updatedAt: plan.updatedAt,
      }),
    );
  });
  api.get("/plans/:slug/chosen.ics", (c) => {
    const { plan } = load(c);
    plans.requireFeature(plan, "calendar");
    if (!plan.chosenDate) throw new AppError(404, "not_found", "No day picked yet");
    c.header("Content-Type", "text/calendar; charset=utf-8");
    c.header("Content-Disposition", `attachment; filename="timefinder-${plan.chosenDate}.ics"`);
    return c.body(
      chosenDayIcs({
        uid: plan.id, title: plan.title, date: plan.chosenDate, end: plans.chosenEnd(plan),
        location: [plan.locationName, plan.locationAddress].filter(Boolean).join(", ") || null,
        note: plan.note, url: plans.planLinks(s, plan).public, stamp: s.now(),
      }),
    );
  });

  return api;
}
