import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { hmac } from "../src/lib/crypto";
import { accounts } from "../src/db/schema";
import { deleteIdleAccounts } from "../src/services/cleanup";
import { grantAdmin } from "../src/services/admin-grant";
import { client, organiser, setup } from "./helpers";

function person(t: ReturnType<typeof setup>, id: string) {
  const c = client(t.app), exp = Math.floor(t.s.now().getTime() / 1000) + 3600;
  t.db.insert(accounts).values({ id, displayName: id, createdAt: "2020-01-01T00:00:00.000Z" }).run();
  c.jar.set("tf_acct", `${id}.${exp}.${hmac(t.s.config.sessionSecret, `acct.${id}.${exp}`)}`);
  return c;
}
const flags = (t: ReturnType<typeof setup>, id: string) => t.db.select({ admin: accounts.isAdmin, keep: accounts.keepForever }).from(accounts).where(eq(accounts.id, id)).get();
const ID = "acct_owner_0001", OTHER = "acct_other_0001";

describe("A43: the organiser's account", () => {
  it("is never deleted for being idle, but its person can still delete it", async () => {
    const t = setup(), me = person(t, ID); person(t, OTHER);
    expect(grantAdmin(t.db, "acct_missing_01")).toBe(false);
    expect(grantAdmin(t.db, ID)).toBe(true);
    expect((await me.get("/api/v1/account")).data.account).toMatchObject({ kept: true, delete_at: null });
    expect(deleteIdleAccounts(t.s)).toBe(1);
    expect(t.db.select().from(accounts).all().map((a) => a.id)).toEqual([ID]);
    expect((await me.del("/api/v1/account")).status).toBe(200);
    expect(flags(t, ID)).toBeUndefined();
  });

  it("can't be switched on through the API, and being signed in isn't enough for /admin", async () => {
    const t = setup(), me = person(t, OTHER);
    for (const b of [{ is_admin: true }, { isAdmin: true }, { keep_forever: true }, { display_name: "Sam", keepForever: true }]) expect((await me.patch("/api/v1/account", b)).status).toBe(400);
    expect(flags(t, OTHER)).toEqual({ admin: false, keep: false });
    grantAdmin(t.db, OTHER);
    expect((await me.get("/api/v1/admin/session")).data.admin).toBe(false);
    expect((await me.post("/api/v1/admin/login/account", { response: {} })).status).toBe(401);
    expect((await me.get("/api/v1/admin/session")).data.admin).toBe(false);
  });

  it("keeps events under the account when it's also signed in as organiser", async () => {
    const t = setup(), me = person(t, ID), org = await organiser(t.app);
    for (const [k, v] of me.jar) org.jar.set(k, v);
    const { slug } = (await org.post("/api/v1/plans", { title: "Beach day", start: "2027-01-01", end: "2027-01-02" })).data;
    expect((await me.get("/api/v1/account")).data.plans.map((p: { slug: string }) => p.slug)).toEqual([slug]);
  });
});
