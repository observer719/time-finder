import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { plans } from "../src/db/schema";
import { client, organiser, setup } from "./helpers";

const PW = "prawns on ice";
async function locked(opts: Parameters<typeof setup>[0] = {}, extra: Record<string, unknown> = { password: PW }) {
  const t = setup(opts), org = await organiser(t.app);
  const made = await org.post("/api/v1/plans", { title: "Beach day", start: "2027-01-01", end: "2027-01-10", most_wanted: ["Esky"], ...extra });
  expect(made.status).toBe(201);
  const base = `/api/v1/plans/${made.data.slug}`;
  const guest = () => client(t.app);
  const join = async (c: ReturnType<typeof guest>, name: string) => (await c.post(`${base}/participants`, { name })).data?.participant.id as string;
  return { ...t, org, base, slug: made.data.slug as string, guest, join };
}

describe("A37: plan password", () => {
  it("is off unless asked for", async () => {
    const { base, guest } = await locked({}, {});
    const r = await guest().get(base);
    expect(r.status).toBe(200);
    expect(r.data.plan).toMatchObject({ has_password: false, feed_key: null });
  });

  it("shows nothing about the plan and allows nothing without the password", async () => {
    const { base, slug, org, guest } = await locked();
    const item = (await org.get(base)).data.items[0].id;
    const g = guest();
    for (const [m, p, b] of [
      ["GET", ""], ["GET", "/best-days"], ["GET", "/export.csv"], ["GET", "/distance?postcode=2000"], ["GET", "/calendar.ics"], ["GET", "/calendar.ics?key=nope"], ["GET", "/chosen.ics"],
      ["POST", "/participants", { name: "Sneaky" }], ["POST", "/notes", { text: "hi" }], ["POST", "/items", { title: "x" }], ["PUT", `/items/${item}/pledge`, { qty: 1 }],
      ["PUT", "/password", { password: null }], ["DELETE", "/removed"], ["PATCH", "", { title: "x" }], ["DELETE", ""],
    ] as const) {
      const r = await g.raw(m, base + p, b);
      expect([m, p, r.status, r.error?.code]).toEqual([m, p, 403, "password_needed"]);
      expect(JSON.stringify(r.json)).not.toContain("Beach");
    }
    const page = await g.get(`/p/${slug}`);
    if (page.status === 200) expect(await page.res.text()).not.toContain("Beach");
  });

  it("opens with the right password only, and the organiser never needs it", async () => {
    const { base, org, guest, join } = await locked();
    const g = guest();
    expect((await g.post(`${base}/unlock`, { password: "wrong one" })).error.code).toBe("wrong_password");
    expect((await g.get(base)).status).toBe(403);
    expect((await g.post(`${base}/unlock`, { password: ` ${PW} ` })).status).toBe(200);
    expect((await g.get(base)).status).toBe(200);
    expect(await join(g, "Alex")).toBeTruthy();
    expect((await org.get(base)).status).toBe(200);
  });

  it("stops guessing, and an unlock for one plan doesn't open another", async () => {
    const { base, org, guest } = await locked({ rateLimits: true });
    const other = (await org.post("/api/v1/plans", { title: "Other", start: "2027-01-01", end: "2027-01-02", password: PW })).data.slug;
    const g = guest();
    expect((await g.post(`${base}/unlock`, { password: PW })).status).toBe(200);
    expect((await g.get(`/api/v1/plans/${other}`)).status).toBe(403);
    let last = 0;
    for (let i = 0; i < 20; i++) last = (await g.post(`${base}/unlock`, { password: `guess ${i}` })).status;
    expect(last).toBe(429);
  });

  it("changing it ends old unlocks; people who've joined stay in unless the organiser says otherwise", async () => {
    const { base, org, guest, join } = await locked();
    const joined = guest(), looked = guest();
    for (const g of [joined, looked]) await g.post(`${base}/unlock`, { password: PW });
    await join(joined, "Alex");
    const feed = (await joined.get(base)).data.plan.feed_key;
    expect((await guest().get(`${base}/calendar.ics?key=${feed}`)).status).toBe(200);

    expect((await org.put(`${base}/password`, { password: "new one" })).status).toBe(200);
    expect((await looked.get(base)).error.code).toBe("password_needed");
    expect((await joined.get(base)).status).toBe(200);
    expect((await guest().get(`${base}/calendar.ics?key=${feed}`)).status).toBe(403);
    expect((await looked.post(`${base}/unlock`, { password: PW })).error.code).toBe("wrong_password");

    await org.put(`${base}/password`, { password: "newer one", ask_everyone: true });
    expect((await joined.get(base)).error.code).toBe("password_needed");
    await joined.post(`${base}/unlock`, { password: "newer one" });
    expect((await joined.get(base)).data.me.participant_ids).toHaveLength(1);

    await org.put(`${base}/password`, { password: null });
    expect((await guest().get(base)).status).toBe(200);
    expect((await org.put(`${base}/password`, { password: "abc" })).status).toBe(400);
  });

  it("a free account manages the password and people on its own plan, and no one else's", async () => {
    const t = setup(), app = createApp({ ...t.s, config: { ...t.s.config, devLogin: true } });
    const owner = client(app), alex = client(app);
    await owner.get("/dev/account");
    const made = await owner.post("/api/v1/plans", { title: "Beach day", start: "2027-01-01", end: "2027-01-02", password: PW });
    const base = `/api/v1/plans/${made.data.slug}`;
    expect((await owner.get(base)).data).toMatchObject({ admin: true, plan: { has_password: true } });
    await alex.post(`${base}/unlock`, { password: PW });
    const id = (await alex.post(`${base}/participants`, { name: "Alex" })).data.participant.id;
    expect((await alex.put(`${base}/password`, { password: null })).status).toBe(403);
    expect((await alex.del(`${base}/removed`)).status).toBe(403);
    expect((await owner.put(`${base}/password`, { password: "new one" })).status).toBe(200);
    expect((await owner.del(`${base}/participants/${id}?block=1`)).data.blocked).toBe(true);
    expect((await alex.get(base)).error.code).toBe("removed");

    const org = await organiser(app), theirs = (await org.post("/api/v1/plans", { title: "Other", start: "2027-01-01", end: "2027-01-02", password: PW })).data.slug;
    expect((await owner.put(`/api/v1/plans/${theirs}/password`, { password: null })).status).toBe(403);
  });

  it("never sends the password or its hash to anyone", async () => {
    const { base, org, guest, db, slug } = await locked();
    const [salt, hash] = db.select().from(plans).get()!.passwordHash!.split(".");
    const g = guest();
    await g.post(`${base}/unlock`, { password: PW });
    for (const c of [org, g, guest()])
      for (const p of ["/api/v1/plans", base, `${base}/best-days`, `${base}/export.csv`, `${base}/mcp`, "/api/v1/admin/stats", "/api/v1/admin/session", "/api/v1/account", `/p/${slug}`]) {
        const r = await c.get(p);
        const text = r.json ? JSON.stringify(r.json) : await r.res.text();
        for (const secret of [salt, hash, PW]) expect(text).not.toContain(secret);
      }
  });
});

describe("A37: removing people", () => {
  it("frees what they were bringing and blocks their device until the organiser lets them back", async () => {
    const { base, org, guest, join } = await locked({}, {});
    const a = guest(), b = guest();
    const alex = await join(a, "Alex"), sam = await join(b, "Sam");
    const item = (await org.get(base)).data.items[0].id;
    await a.put(`${base}/items/${item}/pledge`, { qty: 1 });
    expect((await org.get(base)).data.items[0].pledges).toHaveLength(1);
    expect((await a.patch(`${base}/participants/${alex}`, { ride: "driving", seats: 3, postcode: "2560" })).status).toBe(200);
    const hop = await b.put(`${base}/carpool/${alex}`, { rider_id: sam });

    expect((await b.del(`${base}/participants/${alex}?block=1`)).status).toBe(403);
    expect((await org.del(`${base}/participants/${alex}?block=1`)).data).toEqual({ deleted: true, blocked: true });
    const after = (await org.get(base)).data;
    expect(after.participants.map((p: { name: string }) => p.name)).toEqual(["Sam"]);
    expect(after.items[0].pledges).toHaveLength(0);
    expect(hop.status).toBe(200);
    expect(JSON.stringify(after.carpool)).not.toContain(alex);
    expect(after.plan.removed_people).toBe(1);
    expect((await a.get(base)).error.code).toBe("removed");
    expect((await a.post(`${base}/participants`, { name: "Alex2" })).error.code).toBe("removed");
    expect((await b.get(base)).data.plan.removed_people).toBe(0);

    await org.del(`${base}/removed`);
    expect(await join(a, "Alex")).toBeTruthy();
  });

  it("the password doesn't get a blocked device back in, and plain removal doesn't block", async () => {
    const { base, org, guest, join } = await locked();
    const a = guest(), b = guest();
    for (const g of [a, b]) await g.post(`${base}/unlock`, { password: PW });
    const alex = await join(a, "Alex"), sam = await join(b, "Sam");
    await org.del(`${base}/participants/${alex}?block=1`);
    expect((await a.post(`${base}/unlock`, { password: PW })).error.code).toBe("removed");
    expect((await org.del(`${base}/participants/${sam}`)).data.blocked).toBe(false);
    expect((await b.get(base)).status).toBe(200);
  });

  it("doesn't block a device someone else on the plan is using", async () => {
    const { base, org, guest, join } = await locked({}, {});
    const shared = guest();
    const alex = await join(shared, "Alex");
    await join(shared, "Sam");
    expect((await org.del(`${base}/participants/${alex}?block=1`)).data).toEqual({ deleted: true, blocked: false });
    expect((await shared.get(base)).status).toBe(200);
  });
});
