import { getTableConfig } from "drizzle-orm/sqlite-core";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app";
import { dailyGeo, hourlyLoad } from "../src/db/schema";
import { Usage } from "../src/services/usage";
import { client, join, makePlan, setup } from "./helpers";

const PAGE = { "sec-fetch-dest": "document" };
const cf = (country: string, region?: string) => ({ ...PAGE, "cf-connecting-ip": "203.0.113.77", "cf-ipcountry": country, ...(region && { "cf-region": region }) });
function app2(now = () => new Date("2027-01-10T02:00:00Z"), trust = true) {
  const base = setup({ now }), seen: string[] = [];
  base.s.config.trustForwardedFor = trust;
  const near = (ip: string) => { seen.push(ip); return ip === "198.51.100.9" ? { lat: -37, lon: 144, country: "AU", region: "Victoria" } : null; };
  const usage = new Usage(base.s);
  return { ...base, usage, seen, app: createApp(base.s, { indexHtml: () => "<html><!--og--></html>", usage, places: { dbFile: null, bias: { lookup: near, trustProxy: false, devNear: { lat: -33, lon: 151 } } } }) };
}

describe("analytics (A30)", () => {
  it("is for the site organiser only, and checks the period", async () => {
    const { app } = app2();
    const { org } = await makePlan(app);
    expect((await client(app).get("/api/v1/admin/stats")).status).toBe(401);
    expect((await org.get("/api/v1/admin/stats?days=365")).status).toBe(400);
    expect((await org.get("/api/v1/admin/stats?days=7")).data.series).toHaveLength(7);
  });

  it("has no column that could hold a person, plan, address or city, and never stores the address", async () => {
    const cols = (t: any) => getTableConfig(t).columns.map((c) => c.name).sort();
    expect(cols(dailyGeo)).toEqual(["count", "country", "day", "kind", "region"]);
    expect(cols(hourlyLoad)).toEqual(["count", "hour", "metric"]);
    const { app, db, usage } = app2(), log = [vi.spyOn(console, "log"), vi.spyOn(console, "error")];
    const { slug, base } = await makePlan(app);
    await client(app).get(`/p/${slug}`, { ...PAGE, "cf-connecting-ip": "198.51.100.9", "user-agent": "SecretBrowser/1" });
    await join(client(app, { "cf-connecting-ip": "198.51.100.9" }), base, "Sam");
    usage.save();
    const all = JSON.stringify([db.select().from(dailyGeo).all(), db.select().from(hourlyLoad).all(), log.map((l) => l.mock.calls)]);
    expect(all).toContain("Victoria");
    for (const x of ["198.51", "SecretBrowser", slug, "Sam"]) expect(all).not.toContain(x);
    log.forEach((l) => l.mockRestore());
  });

  it("counts page opens by place, but not the organiser, link previews or bots", async () => {
    const { app, seen } = app2();
    const { org, slug } = await makePlan(app);
    const visit = (h: Record<string, string>, n = 1) => Promise.all(Array.from({ length: n }, () => client(app).get(`/p/${slug}`, h)));
    await visit(cf("AU", "New South Wales"), 6);
    await visit(cf("AU", "Tasmania"), 2);
    await visit(cf("NZ", "Auckland"), 3);
    await visit({ ...PAGE, "cf-connecting-ip": "198.51.100.9" });
    await visit({ ...PAGE, "x-forwarded-for": "127.0.0.1" });
    await visit({ ...PAGE, "cf-ipcountry": "XX" });
    await visit(cf("AU", "<b>1=1</b>"));
    await visit({ "cf-ipcountry": "AU" });
    await org.get(`/p/${slug}`, cf("AU", "Queensland"));
    const { totals, countries, australia, series } = (await org.get("/api/v1/admin/stats")).data;
    expect(totals.visits).toBe(15);
    expect(countries).toEqual([{ code: "AU", visits: 10 }, { code: "NZ", visits: 3 }, { code: "local", visits: 1 }, { code: "unknown", visits: 1 }]);
    expect(australia).toEqual([{ name: "New South Wales", visits: 6 }, { name: "Other", visits: 4 }]);
    expect(series.at(-1)).toMatchObject({ date: "2027-01-10", visits: 15 });
    expect(seen).toEqual(["198.51.100.9"]);
  });

  it("ignores location headers unless they came through the tunnel", async () => {
    const from = async (trust: boolean, remoteAddress: string) => {
      const { app, db, usage } = app2(undefined, trust), { slug } = await makePlan(app);
      await app.request(`/p/${slug}`, { headers: cf("NZ", "Auckland") }, { incoming: { socket: { remoteAddress } } });
      usage.save();
      return db.select().from(dailyGeo).all().map((r) => [r.country, r.region]);
    };
    expect(await from(true, "172.18.0.4")).toEqual([["NZ", "Auckland"]]);
    expect(await from(false, "172.18.0.4")).toEqual([["local", ""]]);
    expect(await from(true, "198.51.100.9")).toEqual([["AU", "Victoria"]]);
    expect(await from(false, "198.51.100.9")).toEqual([["AU", "Victoria"]]);
  });

  it("counts people, plans and joins from the change log, on the right local day", async () => {
    let now = new Date("2027-01-08T13:30:00Z"); // already 9 Jan in Sydney
    const { app } = app2(() => now);
    const { org, base } = await makePlan(app);
    await makePlan(app, { title: "Nobody here" });
    const sam = client(app), p = await join(sam, base, "Sam");
    await join(client(app), base, "Bea");
    await sam.post(`${base}/participants`, { name: "Gran", on_behalf: true });
    now = new Date("2027-01-10T02:00:00Z");
    await sam.put(`${base}/participants/${p.participant.id}/responses`, [{ date: "2027-01-16", state: "free" }]);
    const d = (await org.get("/api/v1/admin/stats?days=7")).data;
    expect(d.totals).toMatchObject({ active_plans: 1, plans_made: 2, joined: 3, guests: 2, accounts: 0, new_accounts: 0 });
    expect(d.series.find((x: { date: string }) => x.date === "2027-01-09").joined).toBe(3);
  });

  it("adds up across restarts, keeps the highest peak, and forgets hours after 30 days", () => {
    let now = new Date("2027-01-01T00:00:10Z");
    const { s, db } = setup({ now: () => now });
    for (const n of [3, 5]) {
      const u = new Usage(s);
      for (let i = 0; i < n; i++) u.request(10, 200);
      u.count("visit", { country: "AU", region: "Victoria" });
      u.save(); u.save();
    }
    const load = () => Object.fromEntries(db.select().from(hourlyLoad).all().map((r) => [r.metric, r.count]));
    expect(load()).toEqual({ requests: 8, ms_25: 8, max_per_minute: 5 });
    expect(db.select().from(dailyGeo).all()).toEqual([{ day: "2027-01-01", country: "AU", region: "Victoria", kind: "visit", count: 2 }]);
    now = new Date("2027-02-02T00:00:00Z");
    const u = new Usage(s); u.request(10, 200); u.save();
    expect(load()).toEqual({ requests: 1, ms_25: 1, max_per_minute: 1 });
    expect(db.select().from(dailyGeo).all()).toHaveLength(1);
  });

  it("says when to scale, but not from a handful of requests", () => {
    const { s } = setup({ now: () => new Date("2027-01-01T00:00:00Z") }), u = new Usage(s);
    for (let i = 0; i < 20; i++) u.request(5000, 500);
    expect(u.report(7).scale).toMatchObject({ requests: 20, enough: false });
    expect(u.report(7).scale.over).not.toContain("p95_ms");
    for (let i = 0; i < 400; i++) u.request(i % 2 ? 450 : 20, 200);
    const r = u.report(7).scale;
    expect(r).toMatchObject({ requests: 420, enough: true, p95_ms: 500, peak_per_minute: 420, error_percent: 4.8 });
    expect(r.over).toEqual(expect.arrayContaining(["p95_ms", "peak_per_minute", "error_percent"]));
    expect(r.over).not.toContain("db_mb");
  });

  it("a failed save doesn't break the app, and is tried again", () => {
    const { s, db } = setup(), u = new Usage(s), quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    u.count("visit", { country: "NZ", region: "" });
    db.$client.exec("ALTER TABLE daily_geo RENAME TO away"); u.save();
    db.$client.exec("ALTER TABLE away RENAME TO daily_geo"); u.save();
    expect(db.select().from(dailyGeo).all()).toHaveLength(1);
    quiet.mockRestore();
  });
});
