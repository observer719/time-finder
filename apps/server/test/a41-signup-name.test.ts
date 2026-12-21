import { describe, expect, it } from "vitest";
import { hmac } from "../src/lib/crypto";
import { accounts } from "../src/db/schema";
import { client, makePlan, setup } from "./helpers";

function signIn(t: ReturnType<typeof setup>, name: string, id = "acct_test_0001") {
  const c = client(t.app), exp = Math.floor(Date.now() / 1000) + 3600;
  t.db.insert(accounts).values({ id, displayName: name, createdAt: new Date().toISOString() }).run();
  c.jar.set("tf_acct", `${id}.${exp}.${hmac(t.s.config.sessionSecret, `acct.${id}.${exp}`)}`);
  return c;
}
const event = { title: "Beach day", start: "2027-01-01", end: "2027-01-05" };
const pizza = { kind: "emoji", value: "🍕", colour: "mint", shape: "leaf" };

describe("A41: names, avatars and the organiser's own picks", () => {
  it("lets someone with a new account make an event, join it by name and save days", async () => {
    const t = setup(), me = signIn(t, "Morgan");
    expect((await me.patch("/api/v1/account", { preferred_sticker: pizza })).data).toMatchObject({ needs_name: false, preferred_sticker: pizza });
    const base = `/api/v1/plans/${(await me.post("/api/v1/plans", event)).data.slug}`;
    expect((await me.get(base)).data.me).toMatchObject({ name: "Morgan", participant_ids: [] });
    const p = (await me.post(`${base}/participants`, { name: "Morgan" })).data.participant;
    expect(p.sticker).toMatchObject(pizza);
    expect((await me.put(`${base}/participants/${p.id}/responses`, [{ date: "2027-01-02", state: "free" }])).status).toBe(200);
    expect((await me.get(base)).data.responses).toMatchObject([{ participant_id: p.id, date: "2027-01-02", state: "free" }]);
    // The avatar is only for the person's own spot.
    expect((await me.post(`${base}/participants`, { name: "Robin", on_behalf: true })).data.participant.sticker.kind).toBe("initials");
  });

  it("asks accounts with a made-up name, and takes the name they join with", async () => {
    const t = setup(), me = signIn(t, "Time Finder 1a2b3c4d"), { base } = await makePlan(t.app);
    const account = async () => (await me.get("/api/v1/account")).data.account;
    expect((await account()).needs_name).toBe(true);
    expect((await me.get(base)).data.me.name).toBeNull();
    await me.post(`${base}/participants`, { name: "Morgan" });
    expect(await account()).toMatchObject({ display_name: "Morgan", needs_name: false });
    await me.post(`${base}/participants`, { name: "Robin", on_behalf: true });
    expect((await account()).display_name).toBe("Morgan");
  });

  it("checks names and avatars, and only for the signed-in person", async () => {
    const t = setup(), me = signIn(t, "Morgan"), set = (b: unknown) => me.patch("/api/v1/account", b);
    for (const bad of [{ display_name: " " }, { display_name: "x".repeat(200) }, { preferred_sticker: { ...pizza, value: "https://example.com/a.png" } }]) expect((await set(bad)).status).toBe(400);
    expect((await client(t.app).patch("/api/v1/account", { display_name: "Sam" })).status).toBe(401);
    expect((await client(t.app).post("/api/v1/account/register/options", {})).status).toBe(400);
    expect((await set({ preferred_sticker: pizza })).status).toBe(200);
    expect((await set({ preferred_sticker: null })).data.preferred_sticker).toBeNull();
  });
});
