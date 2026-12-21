import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { accountDeleteAt } from "@timefinder/shared";
import { createApp } from "../src/app";
import { accounts, participants, plans } from "../src/db/schema";
import { deleteIdleAccounts } from "../src/services/cleanup";
import { client, join, makePlan, setup } from "./helpers";

const start = "2027-01-10T02:00:00.000Z";
function world() {
  let now = new Date(start);
  const base = setup({ now: () => now });
  return { ...base, app: createApp({ ...base.s, config: { ...base.s.config, devLogin: true } }), at: (iso: string) => { now = new Date(iso); } };
}

describe("accounts go 2 years after the last sign-in (A33)", () => {
  it("counts calendar years, and copes with 29 February", () => {
    expect(accountDeleteAt(start)).toBe("2029-01-10T02:00:00.000Z");
    expect(accountDeleteAt("2028-02-29T12:00:00.000Z")).toBe("2030-02-28T12:00:00.000Z");
  });

  it("tells the person, and signing in again restarts the clock", async () => {
    const { app, s, db, at } = world(), me = client(app);
    await me.get("/dev/account");
    expect((await me.get("/api/v1/account")).data.account).toMatchObject({ last_login_at: start, delete_at: "2029-01-10T02:00:00.000Z" });
    at("2029-01-09T00:00:00Z");
    await me.get("/dev/account");
    expect((await me.get("/api/v1/account")).data.account.delete_at).toBe("2031-01-09T00:00:00.000Z");
    at("2029-01-11T00:00:00Z");
    expect(deleteIdleAccounts(s)).toBe(0);
    expect(db.select().from(accounts).all()).toHaveLength(1);
  });

  it("deletes the account and its plans on the day, not before, and leaves everyone else's alone", async () => {
    const { app, s, db, at } = world(), me = client(app);
    const other = await makePlan(app, { title: "Someone else's" });
    const p = await join(me, other.base, "Sam");
    await me.get("/dev/account");
    await me.post("/api/v1/account/claim", {});
    const spot = () => db.select().from(participants).where(eq(participants.id, p.participant.id)).get();
    expect(spot()!.accountId).toBe("demo-account");
    const mine = (await me.post("/api/v1/plans", { title: "Mine", start: "2027-01-16", end: "2027-01-17" })).data.slug;
    db.insert(accounts).values({ id: "newer", displayName: "Newer", createdAt: start, lastLoginAt: "2028-06-01T00:00:00.000Z" }).run();
    at("2029-01-10T01:59:59Z");
    expect(deleteIdleAccounts(s)).toBe(0);
    at("2029-01-10T02:00:00Z");
    expect(deleteIdleAccounts(s)).toBe(1);
    expect(db.select().from(accounts).all().map((a) => a.id)).toEqual(["newer"]);
    expect(db.select().from(plans).where(eq(plans.slug, mine)).all()).toHaveLength(0);
    expect(spot()).toMatchObject({ name: "Sam", accountId: null });
  });

  it("accounts from before this change count from when they were made", () => {
    const { s, db, at } = world();
    db.insert(accounts).values({ id: "old", displayName: "Old", createdAt: start }).run();
    at("2029-01-09T00:00:00Z");
    expect(deleteIdleAccounts(s)).toBe(0);
    at("2029-01-11T00:00:00Z");
    expect(deleteIdleAccounts(s)).toBe(1);
  });
});
