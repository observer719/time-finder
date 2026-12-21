import { describe, expect, it } from "vitest";
import { client, join, makePlan, setup } from "./helpers";

const editPath = (link: string) => new URL(link).pathname;

describe("CL-04 join, sticker, device cookie, edit link, add someone else", () => {
  it("join sets an HttpOnly device cookie and returns the personal edit link", async () => {
    const { app, db } = setup();
    const { base } = await makePlan(app);
    const a = client(app);
    const r = await a.raw("POST", `${base}/participants`, { name: "Alex Brown" });
    expect(r.status).toBe(201);
    const sc = r.res.headers.getSetCookie().join(";");
    expect(sc).toMatch(/cld_\w+=/);
    expect(sc).toMatch(/HttpOnly/i);
    expect(sc).toMatch(/SameSite=Lax/i);
    expect(r.data.edit_link).toMatch(/\/p\/[0-9A-Za-z]{16}\/me\/[0-9A-Za-z]{22}$/);
    expect(r.data.participant.sticker).toMatchObject({ kind: "initials", value: "AB" });
    const v = await a.get(base);
    expect(v.data.me.participant_ids).toEqual([r.data.participant.id]);
    // The edit token is stored hashed only.
    const token = r.data.edit_link.split("/").pop();
    expect(JSON.stringify(db.$client.prepare("SELECT * FROM participants").all())).not.toContain(token);
  });

  it("stores no IP address anywhere", async () => {
    const { app, db } = setup();
    const { base } = await makePlan(app);
    await join(client(app, { "cf-connecting-ip": "203.0.113.77" }), base, "Sam");
    const dump = db.$client.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((t: any) => JSON.stringify(db.$client.prepare(`SELECT * FROM "${t.name}"`).all())).join("");
    expect(dump).not.toContain("203.0.113.77");
  });

  it("names are case-insensitive: the same name prompts 'Is this you?'", async () => {
    const { app } = setup();
    const { base } = await makePlan(app);
    await join(client(app), base, "Priya");
    const r = await client(app).post(`${base}/participants`, { name: "  PRIYA " });
    expect(r.status).toBe(409);
    expect(r.error.code).toBe("name_taken");
    expect(r.error.message).toMatch(/Is this you/);
  });

  it("edit link signs in a second device; a rotated link stops working", async () => {
    const { app } = setup();
    const { base, org } = await makePlan(app);
    const phone = client(app);
    const j = await join(phone, base, "Alex");
    const laptop = client(app);
    const open = await laptop.get(editPath(j.edit_link));
    expect(open.status).toBe(302);
    expect((await laptop.get(base)).data.me.participant_ids).toEqual([j.participant.id]);
    // Both devices keep working.
    expect((await phone.put(`${base}/participants/${j.participant.id}/responses`, [{ date: "2027-01-02", state: "free" }])).status).toBe(200);
    // Organiser reissues: old link 404s, new one works.
    const fresh = await org.post(`${base}/participants/${j.participant.id}/edit-link`, { rotate: true });
    expect(fresh.status).toBe(200);
    expect((await client(app).get(editPath(j.edit_link))).status).toBe(404);
    const third = client(app);
    expect((await third.get(editPath(fresh.data.edit_link))).status).toBe(302);
    expect((await third.get(base)).data.me.participant_ids).toEqual([j.participant.id]);
  });

  it("Add someone else creates an 'added by' profile the adder (and organiser) can edit; taking over drops the badge", async () => {
    const { app } = setup();
    const { base } = await makePlan(app);
    const me = client(app);
    const mine = await join(me, base, "Alex Brown");
    const r = await me.post(`${base}/participants`, { name: "Grandma", on_behalf: true });
    expect(r.status).toBe(201);
    expect(r.data.participant.added_by).toBe(mine.participant.id);
    const gid = r.data.participant.id;
    expect((await me.put(`${base}/participants/${gid}/responses`, [{ date: "2027-01-03", state: "maybe" }])).status).toBe(200);
    expect((await client(app).put(`${base}/participants/${gid}/responses`, [])).status).toBe(403);
    const view = await me.get(base);
    expect(view.data.me.editable_ids.sort()).toEqual([mine.participant.id, gid].sort());
    expect(view.data.participants.find((p: any) => p.id === gid).added_by_sticker).toBe("AB");
    // Grandma opens her link: it moves to her device.
    const gran = client(app);
    await gran.get(editPath(r.data.edit_link));
    const after = await gran.get(base);
    expect(after.data.participants.find((p: any) => p.id === gid).added_by).toBeNull();
    expect((await me.put(`${base}/participants/${gid}/responses`, [])).status).toBe(403);
  });

  it("on-behalf needs a profile on this device first", async () => {
    const { app } = setup();
    const { base } = await makePlan(app);
    expect((await client(app).post(`${base}/participants`, { name: "X", on_behalf: true })).status).toBe(403);
  });

  it("sticker can be customised: one emoji, or up to two characters, from the palette", async () => {
    const { app } = setup();
    const { base } = await makePlan(app);
    const a = client(app);
    const j = await join(a, base, "Sam Moss");
    const url = `${base}/participants/${j.participant.id}`;
    expect((await a.patch(url, { sticker: { kind: "emoji", value: "🦙", colour: "lilac" } })).data.sticker).toMatchObject({ kind: "emoji", value: "🦙", colour: "lilac" });
    expect((await a.patch(url, { sticker: { kind: "emoji", value: "👍🏽" } })).status).toBe(200); // one grapheme with skin tone
    expect((await a.patch(url, { sticker: { kind: "emoji", value: "🦙🦙" } })).status).toBe(400);
    expect((await a.patch(url, { sticker: { kind: "text", value: "S!" } })).status).toBe(200);
    expect((await a.patch(url, { sticker: { kind: "text", value: "abc" } })).status).toBe(400);
    expect((await a.patch(url, { sticker: { kind: "text", value: "x", colour: "hotpink" } })).status).toBe(400);
    expect((await a.patch(url, { sticker: { kind: "initials" } })).data.sticker.value).toBe("SM");
    expect((await client(app).patch(url, { sticker: { kind: "initials" } })).status).toBe(403);
  });

  it("only the organiser can rename or star someone", async () => {
    const { app } = setup();
    const { base, org } = await makePlan(app);
    const a = client(app);
    const j = await join(a, base, "Jo");
    expect((await a.patch(`${base}/participants/${j.participant.id}`, { name: "Joanne" })).status).toBe(403);
    const r = await org.patch(`${base}/participants/${j.participant.id}`, { name: "Joanne K", must_come: true });
    expect(r.data).toMatchObject({ name: "Joanne K", must_come: true });
    expect(r.data.sticker.value).toBe("JK");
  });

  it("80-character name cap and plain text only", async () => {
    const { app } = setup();
    const { base } = await makePlan(app);
    expect((await client(app).post(`${base}/participants`, { name: "x".repeat(81) })).status).toBe(400);
    const r = await client(app).post(`${base}/participants`, { name: "<b>Bold</b>\u0000" });
    expect(r.data.participant.name).toBe("<b>Bold</b>"); // stored as text; the UI never renders it as HTML
  });

  it("locked joins = 423", async () => {
    const { app } = setup();
    const { base, org } = await makePlan(app);
    const a = client(app);
    await join(a, base, "Before");
    await org.patch(base, { lock_joins: true });
    expect((await client(app).post(`${base}/participants`, { name: "After" })).status).toBe(423);
  });
});
