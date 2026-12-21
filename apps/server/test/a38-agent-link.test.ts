import { Client as McpClient } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { describe, expect, it } from "vitest";
import { accounts, agentAccess, apiTokens } from "../src/db/schema";
import { createApp } from "../src/app";
import { deleteAccount, issueAccountSession } from "../src/auth/account";
import { client, organiser, setup } from "./helpers";

const HOST = "http://localhost:8787", PW = "prawns on ice";
const DAYS = [{ day: "2027-01-02", answer: "free" }];

async function world(opts: Parameters<typeof setup>[0] = {}) {
  const t = setup(opts);
  // Tests sign accounts in directly: real sign-in needs a passkey.
  const outer = createApp(t.s);
  outer.get("/test/in/:id", (c) => { issueAccountSession(c, t.s, c.req.param("id")); return c.text("ok"); });
  const person = async (id: string, name: string) => {
    t.db.insert(accounts).values({ id, displayName: name }).run();
    const c = client(outer);
    await c.get(`/test/in/${id}`);
    return c;
  };
  const makePlan = async (c: ReturnType<typeof client>, extra = {}) =>
    (await c.post("/api/v1/plans", { title: "Beach day", start: "2027-01-01", end: "2027-01-05", most_wanted: ["Esky"], ...extra })).data.slug as string;
  const agent = async (c: ReturnType<typeof client>) => {
    const r = await c.post("/api/v1/account/agent");
    expect(r.status).toBe(201);
    const link = r.data.link as string, path = link.replace(HOST, "").replace("/ai/", "/mcp/");
    const mcp = new McpClient({ name: "test", version: "1" });
    await mcp.connect(new StreamableHTTPClientTransport(new URL(HOST + path), { fetch: async (u, init) => outer.request(String(u).replace(HOST, ""), init as RequestInit) }));
    const call = async (name: string, args: Record<string, unknown> = {}) => {
      const x = (await mcp.callTool({ name, arguments: args })) as { isError?: boolean; content: { text: string }[] };
      return x.isError ? { error: x.content[0].text, data: undefined } : { data: JSON.parse(x.content[0].text).data, error: undefined };
    };
    const works = async () => (await outer.request(path, { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) })).status === 200;
    return { mcp, call, works, link, text: r.data.instructions as string };
  };
  return { ...t, app: outer, person, makePlan, agent };
}

describe("A38: your own AI agent", () => {
  it("is off until turned on, needs an account, and offers nothing that deletes", async () => {
    const w = await world(), kim = await w.person("kim", "Kim");
    expect((await client(w.app).post("/api/v1/account/agent")).status).toBe(401);
    expect((await kim.get("/api/v1/account/agent")).data).toEqual({ enabled: false, events: [] });
    const a = await w.agent(kim);
    const { tools } = await a.mcp.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(["add_item", "best_days", "bring_item", "bring_list", "carpool", "choose_day", "get_plan", "join_event", "list_my_events", "polls", "set_my_days", "update_me", "update_plan", "vote", "who_is_missing"]);
    expect(tools.some((t) => /delete|remove|kick/i.test(t.name) || t.annotations?.destructiveHint)).toBe(false);
    for (const t of tools.filter((x) => !x.annotations?.readOnlyHint && x.name !== "join_event")) expect(t.description).toContain("Let my AI agent make changes");
    expect(a.mcp.getInstructions()).toContain("read-only until");
    expect(await (await w.app.request(a.link.replace(HOST, ""))).text()).toBe(a.text);
    const row = w.db.select().from(apiTokens).get()!;
    expect(JSON.stringify(row)).not.toContain(a.link.split("/ai/")[1]);
  });

  it("joins with days, then is read-only on that event until the person allows changes there", async () => {
    const w = await world(), org = await organiser(w.app), kim = await w.person("kim", "Kim");
    const one = await w.makePlan(org), two = await w.makePlan(org, { title: "Picnic" });
    const a = await w.agent(kim);
    expect((await a.call("get_plan", { event: one })).error).toContain("join_event");
    expect((await a.call("join_event", { event: `${HOST}/p/${one}`, days: DAYS })).data).toMatchObject({ joined: true, days_saved: 1 });
    await a.call("join_event", { event: two, name: "Kimmy" });
    expect((await a.call("get_plan", { event: one })).data.answers).toMatchObject([{ name: "Kim", day: "2027-01-02", answer: "free" }]);
    expect((await a.call("list_my_events")).data.map((e: any) => [e.title, e.changes_allowed]).sort()).toEqual([["Beach day", false], ["Picnic", false]]);

    const writes: [string, Record<string, unknown>][] = [
      ["set_my_days", { days: DAYS }], ["update_me", { postcode: "2560" }], ["bring_item", { title: "Esky" }], ["add_item", { title: "Chips" }],
      ["join_event", { days: DAYS }], ["update_plan", { title: "Mine now" }], ["choose_day", { day: "2027-01-02" }],
    ];
    for (const [name, args] of writes) {
      const r = await a.call(name, { event: one, ...args });
      // The organiser's tools say so plainly: the switch on the event's page wouldn't help here.
      expect([name, r.error]).toEqual([name, expect.stringContaining(["update_plan", "choose_day"].includes(name) ? "Only the organiser" : `${HOST}/p/${one}`)]);
      if (!["update_plan", "choose_day"].includes(name)) expect(r.error).toContain("read-only");
    }
    expect((await kim.get(`/api/v1/plans/${one}`)).data.me.agent).toEqual({ can_write: false });
    expect((await kim.put(`/api/v1/plans/${one}/agent`, { can_write: true })).status).toBe(200);
    expect((await kim.get(`/api/v1/plans/${one}`)).data.me.agent).toEqual({ can_write: true });

    expect((await a.call("set_my_days", { event: one, days: [{ day: "2027-01-03", answer: "maybe", note: "after lunch" }] })).data).toEqual({ saved: 1 });
    expect((await a.call("bring_item", { event: one, title: "esky" })).data).toEqual({ bringing: 1 });
    expect((await a.call("update_me", { event: one, ride: "public_transport", postcode: "2560" })).data).toEqual({ saved: true });
    const v = (await org.get(`/api/v1/plans/${one}`)).data;
    expect(v.responses.map((r: any) => [r.date, r.state]).sort()).toEqual([["2027-01-02", "free"], ["2027-01-03", "maybe"]]);
    expect(v.items[0].pledges).toHaveLength(1);
    await a.call("bring_item", { event: one, title: "Esky", quantity: 0 });
    expect((await org.get(`/api/v1/plans/${one}`)).data.items[0].pledges).toHaveLength(0);
    // Polls (A40): votes by wording, once changes are allowed.
    for (const x of [one, two]) await org.post(`/api/v1/plans/${x}/polls`, { question: "Dinner?", kind: "rank", options: ["Pizza", "Thai"] });
    expect((await a.call("vote", { event: two, question: "Dinner?", choice: ["Thai", "Pizza"] })).error).toContain("read-only");
    expect((await a.call("vote", { event: one, question: "Dinner?", choice: ["Sushi", "Pizza"] })).error).toContain("options");
    expect((await a.call("vote", { event: one, question: "dinner?", choice: ["thai", "Pizza"] })).data).toEqual({ voted: true });
    expect((await a.call("polls", { event: one })).data).toMatchObject([{ question: "Dinner?", in_front: ["Thai"], votes: [{ name: "Kim", choice: ["Thai", "Pizza"] }] }]);
    // Still a guest: allowing changes doesn't make it the organiser, and the other event stays read-only.
    for (const t of [["update_plan", { title: "Mine" }], ["choose_day", { day: "2027-01-02" }]] as const) expect((await a.call(t[0], { event: one, ...t[1] })).error).toContain("Only the organiser");
    expect((await a.call("set_my_days", { event: two, days: DAYS })).error).toContain(two);

    await kim.put(`/api/v1/plans/${one}/agent`, { can_write: false });
    expect((await a.call("set_my_days", { event: one, days: DAYS })).error).toContain("read-only");
  });

  it("changes the details of events its person organises, once allowed, and can't reach anyone else's", async () => {
    const w = await world(), kim = await w.person("kim", "Kim"), lee = await w.person("lee", "Lee");
    const mine = await w.makePlan(kim, { password: PW }), theirs = await w.makePlan(lee, { title: "Private" });
    const a = await w.agent(kim);
    expect((await a.call("list_my_events")).data).toMatchObject([{ event: mine, organiser: true, joined: false }]);
    expect(JSON.stringify(await a.call("get_plan", { event: theirs }))).not.toContain("Private");
    expect((await a.call("update_plan", { event: mine, title: "Lake day" })).error).toContain("read-only");
    await kim.put(`/api/v1/plans/${mine}/agent`, { can_write: true });
    expect((await a.call("update_plan", { event: mine, title: "Lake day" })).error).toBeUndefined();
    expect((await a.call("choose_day", { event: mine, day: "2027-01-02" })).data).toEqual({ chosen_day: "2027-01-02" });
    expect((await a.call("get_plan", { event: mine })).data).toMatchObject({ title: "Lake day", has_password: true });
    expect((await a.call("set_my_days", { event: mine, days: DAYS })).error).toContain("haven't added yourself");
    expect((await kim.put(`/api/v1/plans/${theirs}/agent`, { can_write: true })).status).toBe(404);
    expect((await client(w.app).put(`/api/v1/plans/${theirs}/agent`, { can_write: true })).status).toBe(401);
  });

  it("needs the password on a locked event, again after a change for everyone, and stays out once removed", async () => {
    const w = await world({ rateLimits: true }), org = await organiser(w.app), kim = await w.person("kim", "Kim");
    const slug = await w.makePlan(org, { password: PW }), base = `/api/v1/plans/${slug}`, a = await w.agent(kim);
    expect((await a.call("join_event", { event: slug })).error).toBe("This plan needs a password");
    expect((await a.call("join_event", { event: slug, password: "nope nope" })).error).toContain("not the password");
    expect((await a.call("join_event", { event: slug, password: PW })).data.joined).toBe(true);
    await org.put(`${base}/password`, { password: "brand new", ask_everyone: true });
    expect((await a.call("get_plan", { event: slug })).error).toBe("This plan needs a password");
    expect((await a.call("list_my_events")).data).toMatchObject([{ title: null, needs_password: true }]);
    expect((await a.call("join_event", { event: slug, password: "brand new" })).data).toEqual({ joined: true, already_joined: true });
    const v = await a.call("get_plan", { event: slug });
    expect(v.data.people).toHaveLength(1);
    expect(JSON.stringify(v)).not.toContain("brand new");

    const id = (await org.get(base)).data.participants[0].id;
    expect((await org.del(`${base}/participants/${id}?block=1`)).data.blocked).toBe(true);
    expect((await a.call("join_event", { event: slug, password: "brand new" })).error).toContain("removed you");
    let last = "";
    const other = await w.makePlan(org, { password: PW });
    for (let i = 0; i < 21; i++) last = (await a.call("join_event", { event: other, password: `guess ${i}` })).error ?? "";
    expect(last).not.toContain("not the password");
  });

  it("stops when replaced, turned off, unused for 90 days, or the account goes", async () => {
    let now = new Date("2027-01-01T00:00:00Z");
    const w = await world({ now: () => now }), org = await organiser(w.app), kim = await w.person("kim", "Kim"), slug = await w.makePlan(org);
    const first = await w.agent(kim), second = await w.agent(kim);
    expect([await first.works(), await second.works()]).toEqual([false, true]);
    await second.call("join_event", { event: slug });
    await kim.put(`/api/v1/plans/${slug}/agent`, { can_write: true });
    expect((await kim.del("/api/v1/account/agent")).data).toEqual({ enabled: false, events: [] });
    expect(await second.works()).toBe(false);
    expect((await kim.get(`/api/v1/plans/${slug}`)).data.me.agent).toBeNull();
    expect((await kim.put(`/api/v1/plans/${slug}/agent`, { can_write: true })).status).toBe(409);

    const third = await w.agent(kim);
    expect((await kim.get("/api/v1/account/agent")).data.events).toMatchObject([{ slug, can_write: false }]);
    now = new Date("2027-03-25T00:00:00Z");
    expect(await third.works()).toBe(true);
    now = new Date("2027-06-20T00:00:00Z");
    expect(await third.works()).toBe(true);
    now = new Date("2027-09-20T00:00:00Z");
    expect(await third.works()).toBe(false);

    now = new Date("2027-09-21T00:00:00Z");
    await kim.get("/test/in/kim"); // the browser sign-in lasts 30 days
    const fourth = await w.agent(kim);
    deleteAccount(w.s, "kim");
    expect(await fourth.works()).toBe(false);
    expect([w.db.select().from(apiTokens).all().length, w.db.select().from(agentAccess).all().length]).toEqual([0, 0]);
  });

  it("asks for a name before joining when the account never chose one (A41)", async () => {
    const w = await world(), org = await w.person("acct_org_0001", "Olive"), me = await w.person("acct_new_0001", "Time Finder 1a2b3c4d");
    const slug = await w.makePlan(org), a = await w.agent(me);
    expect((await a.call("join_event", { event: slug })).error).toContain("what name to use");
    expect((await a.call("join_event", { event: slug, name: "Morgan" })).data).toMatchObject({ joined: true });
    expect((await org.get(`/api/v1/plans/${slug}`)).data.participants.map((p: { name: string }) => p.name)).toEqual(["Morgan"]);
  });

  it("doesn't suggest the switch for an event its person doesn't organise", async () => {
    const w = await world(), org = await w.person("acct_org_0001", "Olive"), me = await w.person("acct_me_00001", "Sam");
    const slug = await w.makePlan(org), a = await w.agent(me);
    await a.call("join_event", { event: slug });
    expect((await a.call("update_plan", { event: slug, title: "Mine now" })).error).toBe("Only the organiser can do that");
    expect((await a.call("set_my_days", { event: slug, days: [{ day: "2027-01-02", answer: "free" }] })).error).toContain("Let my AI agent make changes");
  });
});
