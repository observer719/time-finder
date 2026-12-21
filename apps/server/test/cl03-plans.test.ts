import { describe, expect, it } from "vitest";
import { sha256 } from "../src/lib/crypto";
import { client, makePlan, organiser, setup, join } from "./helpers";

describe("CL-03 plan create and read", () => {
  it("creates a plan, returns the admin secret once and stores only its hash", async () => {
    const { app, db } = setup();
    const { slug, secret } = await makePlan(app);
    expect(slug).toMatch(/^[0-9A-Za-z]{16}$/);
    expect(secret.length).toBeGreaterThanOrEqual(22);
    const row = db.$client.prepare("SELECT admin_secret_hash FROM plans").get() as any;
    expect(row.admin_secret_hash).toBe(sha256(secret));
    expect(JSON.stringify(db.$client.prepare("SELECT * FROM plans").all())).not.toContain(secret);
    const view = await client(app).get(`/api/v1/plans/${slug}`);
    expect(view.status).toBe(200);
    expect(view.data.plan.dates).toHaveLength(31);
    expect(JSON.stringify(view.json)).not.toContain(secret);
  });

  it("needs the organiser to create, and location is optional", async () => {
    const { app } = setup();
    expect((await client(app).post("/api/v1/plans", { title: "x", start: "2027-01-01", end: "2027-01-02" })).status).toBe(401);
    const org = await organiser(app);
    const r = await org.post("/api/v1/plans", { title: "No place", dates: ["2027-03-01", "2027-03-02"] });
    expect(r.status).toBe(201);
  });

  it("wrong admin secret = 403, right one works", async () => {
    const { app } = setup();
    const { base, secret } = await makePlan(app);
    const anon = client(app);
    expect((await anon.patch(base, { title: "Hacked" }, { "x-admin-secret": "nope" })).status).toBe(403);
    expect((await anon.patch(base, { title: "Renamed" }, { "x-admin-secret": secret })).status).toBe(200);
  });

  it("unknown slug = 404", async () => {
    const { app } = setup();
    expect((await client(app).get("/api/v1/plans/AAAAAAAAAAAAAAAA")).status).toBe(404);
  });

  it("121 dates = 400, 120 is fine", async () => {
    const { app } = setup();
    const org = await organiser(app);
    expect((await org.post("/api/v1/plans", { title: "Long", start: "2027-01-01", end: "2027-05-01" })).status).toBe(400); // 121 days
    expect((await org.post("/api/v1/plans", { title: "Long", start: "2027-01-01", end: "2027-04-30" })).status).toBe(201); // 120 days
  });

  it("weekday filter keeps only those days", async () => {
    const { app } = setup();
    const { base } = await makePlan(app, { weekdays: [0, 6] });
    const v = await client(app).get(base);
    expect(v.data.plan.dates).toHaveLength(10); // Jan 2027 weekends
  });

  it("hides per-person answers when show_results is off, except for the organiser and the friend themself", async () => {
    const { app } = setup();
    const { base, secret } = await makePlan(app, { show_results: false });
    const a = client(app), b = client(app);
    const pa = await join(a, base, "Alex");
    await join(b, base, "Sam");
    await a.put(`${base}/participants/${pa.participant.id}/responses`, [{ date: "2027-01-16", state: "free" }]);
    expect((await b.get(base)).data.responses).toHaveLength(0);
    expect((await b.get(base)).data.overview[0].people).toBeUndefined();
    expect((await a.get(base)).data.responses).toHaveLength(1);
    expect((await client(app).get(base, { "x-admin-secret": secret })).data.overview[0].people.free).toEqual([pa.participant.id]);
  });

  it("rotating the slug makes the old link 404", async () => {
    const { app } = setup();
    const { base, org, slug } = await makePlan(app);
    const r = await org.post(`${base}/rotate`);
    expect(r.data.slug).not.toBe(slug);
    expect((await client(app).get(base)).status).toBe(404);
    expect((await client(app).get(`/api/v1/plans/${r.data.slug}`)).status).toBe(200);
  });

  it("If-Match conflict on plan edits = 409", async () => {
    const { app } = setup();
    const { base, org } = await makePlan(app);
    const v = await org.get(base);
    expect((await org.patch(base, { title: "One" }, { "if-match": `"${v.data.plan.updated_at}"` })).status).toBe(200);
    expect((await org.patch(base, { title: "Two" }, { "if-match": `"${v.data.plan.updated_at}"` })).status).toBe(409);
  });
});
