import { describe, expect, it } from "vitest";
import { hmac } from "../src/lib/crypto";
import { accounts } from "../src/db/schema";
import { client, join, makePlan, setup } from "./helpers";

/** Passkeys can't be scripted here, so tests make the account row and sign the session cookie directly. */
function signIn(t: ReturnType<typeof setup>, c: ReturnType<typeof client>, id = "acct_test_0001", name = "Sam") {
  if (!t.db.select().from(accounts).all().some((a) => a.id === id)) t.db.insert(accounts).values({ id, displayName: name, createdAt: new Date().toISOString() }).run();
  const exp = Math.floor(Date.now() / 1000) + 3600;
  c.jar.set("tf_acct", `${id}.${exp}.${hmac(t.s.config.sessionSecret, `acct.${id}.${exp}`)}`);
  return id;
}

describe("A11 free accounts", () => {
  it("applies a preferred sticker only to new personal replies", async () => {
    const t = setup();
    const { base } = await makePlan(t.app);
    const guest = client(t.app);
    const sticker = { kind: "emoji", value: "🍕", colour: "mint", shape: "leaf" };
    const set = (value: unknown) => guest.patch("/api/v1/account", { preferred_sticker: value });
    expect((await set(sticker)).status).toBe(401);
    signIn(t, guest);
    expect((await set({ ...sticker, value: "https://example.com/pic" })).status).toBe(400);
    expect((await set(sticker)).data.preferred_sticker).toEqual(sticker);
    expect((await join(guest, base, "Sam")).participant.sticker).toEqual(sticker);
    expect((await join(guest, base, "Chris", { on_behalf: true })).participant.sticker.kind).toBe("initials");
    expect((await set(null)).data.preferred_sticker).toBeNull();
    expect((await guest.get(base)).data.participants[0].sticker).toEqual(sticker);
  });

  it("signed out: no account, can't create plans", async () => {
    const t = setup();
    const c = client(t.app);
    expect((await c.get("/api/v1/account")).data.account).toBeNull();
    expect((await c.post("/api/v1/plans", { title: "x", start: "2027-01-01", end: "2027-01-02" })).status).toBe(401);
    expect((await c.get("/api/v1/plans")).status).toBe(401);
  });

  it("a guest saves their spot, sees it from another device, and can create and organise their own plan", async () => {
    const t = setup();
    const { org, base, slug } = await makePlan(t.app);
    const phone = client(t.app);
    const j = await join(phone, base, "Sam");
    const id = signIn(t, phone);
    const claim = await phone.post("/api/v1/account/claim");
    expect(claim.data.saved_spots).toBe(1);
    const home = await phone.get("/api/v1/account");
    expect(home.data.account.display_name).toBe("Sam");
    expect(home.data.joined).toEqual([expect.objectContaining({ slug, participant_id: j.participant.id, name: "Sam" })]);

    // A new device with no device cookie can edit the saved spot once signed in.
    const laptop = client(t.app);
    signIn(t, laptop, id);
    const v = (await laptop.get(base)).data;
    expect(v.me.editable_ids).toContain(j.participant.id);
    expect(v.me.saved_ids).toEqual([j.participant.id]);
    expect((await laptop.put(`${base}/participants/${j.participant.id}/responses`, [{ date: "2027-01-02", state: "free" }])).status).toBe(200);

    // They can make their own plan and organise it, but not the site organiser's.
    const mine = await laptop.post("/api/v1/plans", { title: "Sam's BBQ", start: "2027-02-01", end: "2027-02-03" });
    expect(mine.status).toBe(201);
    expect((await laptop.get(`/api/v1/plans/${mine.data.slug}`)).data.admin).toBe(true);
    expect((await laptop.get(base)).data.admin).toBe(false);
    expect((await laptop.patch(base, { title: "hijack" })).status).toBe(403);
    const list = await laptop.get("/api/v1/plans");
    expect(list.data.map((p: any) => p.slug)).toEqual([mine.data.slug]);
    // The site organiser still sees everything.
    expect((await org.get("/api/v1/plans")).data).toHaveLength(2);
  });

  it("email is optional and validated; deleting the account removes its plans but keeps saved spots", async () => {
    const t = setup();
    const { base } = await makePlan(t.app);
    const c = client(t.app);
    const j = await join(c, base, "Pat");
    signIn(t, c, "acct_test_0002", "Pat");
    await c.post("/api/v1/account/claim");
    expect((await c.patch("/api/v1/account", { email: "nope" })).status).toBe(400);
    expect((await c.patch("/api/v1/account", { email: "Pat@Example.com" })).data.email).toBe("pat@example.com");
    expect((await c.patch("/api/v1/account", { email: null })).data.email).toBeNull();
    const own = await c.post("/api/v1/plans", { title: "Pat's thing", start: "2027-03-01", end: "2027-03-02" });
    expect((await c.del("/api/v1/account")).status).toBe(200);
    expect((await client(t.app).get(`/api/v1/plans/${own.data.slug}`)).status).toBe(404);
    const v = (await client(t.app).get(base)).data;
    expect(v.participants.map((p: any) => p.id)).toContain(j.participant.id);
    expect((await c.get("/api/v1/account")).data.account).toBeNull();
  });

  it("a forged or expired account cookie is ignored", async () => {
    const t = setup();
    const c = client(t.app);
    t.db.insert(accounts).values({ id: "acct_test_0003", displayName: "X", createdAt: new Date().toISOString() }).run();
    c.jar.set("tf_acct", `acct_test_0003.${Math.floor(Date.now() / 1000) + 3600}.deadbeef`);
    expect((await c.get("/api/v1/account")).data.account).toBeNull();
    const exp = Math.floor(Date.now() / 1000) - 10;
    c.jar.set("tf_acct", `acct_test_0003.${exp}.${hmac(t.s.config.sessionSecret, `acct.acct_test_0003.${exp}`)}`);
    expect((await c.get("/api/v1/account")).data.account).toBeNull();
  });

  it("passkey options are issued for a new account", async () => {
    const t = setup();
    const c = client(t.app);
    const r = await c.post("/api/v1/account/register/options", { display_name: "Robin" });
    expect(r.status).toBe(200);
    expect(r.data.account_id).toBeTruthy();
    expect(r.data.authenticatorSelection.residentKey).toBe("required");
    expect((await c.post("/api/v1/account/login/options")).status).toBe(200);
  });
});
