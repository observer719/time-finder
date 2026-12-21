import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { accounts } from "../src/db/schema";
import { client, join, setup } from "./helpers";

describe("local-only demo account (A32)", () => {
  it("doesn't exist unless local sign-in is on", async () => {
    const { app, db } = setup(), c = client(app);
    expect((await c.get("/dev/account")).status).toBe(404);
    expect(c.jar.size).toBe(0);
    expect(db.select().from(accounts).all()).toHaveLength(0);
  });

  it("signs in to one reusable account that can make plans, without organiser rights over others", async () => {
    const { s, db } = setup();
    const app = createApp({ ...s, config: { ...s.config, devLogin: true } });
    const a = client(app), b = client(app);
    const r = await a.get("/dev/account");
    expect([r.status, r.res.headers.get("location")]).toEqual([302, "/account"]);
    await b.get("/dev/account");
    expect(db.select().from(accounts).all().map((x) => x.displayName)).toEqual(["Demo Organiser"]);
    const made = await a.post("/api/v1/plans", { title: "Beach day", start: "2027-01-16", end: "2027-01-17" });
    expect(made.status).toBe(201);
    const base = `/api/v1/plans/${made.data.slug}`, sam = client(app), p = await join(sam, base, "Sam");
    await join(client(app), base, "Bea");
    await sam.put(`${base}/participants/${p.participant.id}/responses`, [{ date: "2027-01-16", state: "free" }]);
    expect((await b.get("/api/v1/account")).data.plans).toMatchObject([{ title: "Beach day", people: 2, answered: 1, first: "2027-01-16", last: "2027-01-17" }]);
    expect((await a.get("/api/v1/admin/session")).data.admin).toBe(false);
  });
});
