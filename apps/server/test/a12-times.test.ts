import { describe, expect, it } from "vitest";
import { sharedWindow } from "@timefinder/shared";
import { client, join, makePlan, setup } from "./helpers";

describe("A12 time windows on a free day", () => {
  it("saves all day, after, before and between, and rejects bad ones", async () => {
    const { app } = setup();
    const { base } = await makePlan(app, { start: "2027-01-01", end: "2027-01-07" });
    const f = client(app);
    const j = await join(f, base, "Ari");
    const url = `${base}/participants/${j.participant.id}/responses`;
    const ok = await f.put(url, [
      { date: "2027-01-01", state: "free" },
      { date: "2027-01-02", state: "free", from: "17:00" },
      { date: "2027-01-03", state: "free", to: "12:00" },
      { date: "2027-01-04", state: "maybe", from: "10:00", to: "14:30" },
    ]);
    expect(ok.status).toBe(200);
    const v = (await f.get(base)).data;
    const r = (d: string) => v.responses.find((x: any) => x.date === d);
    expect(r("2027-01-01")).toMatchObject({ from: null, to: null });
    expect(r("2027-01-02")).toMatchObject({ from: "17:00", to: null });
    expect(r("2027-01-03")).toMatchObject({ from: null, to: "12:00" });
    expect(r("2027-01-04")).toMatchObject({ from: "10:00", to: "14:30" });
    expect((await f.put(url, [{ date: "2027-01-05", state: "free", from: "15:00", to: "09:00" }])).status).toBe(400);
    expect((await f.put(url, [{ date: "2027-01-05", state: "busy", from: "15:00" }])).status).toBe(400);
    expect((await f.put(url, [{ date: "2027-01-05", state: "free", from: "5pm" }])).status).toBe(400);
  });

  it("days show the window everyone free shares", async () => {
    const { app } = setup();
    const { org, base } = await makePlan(app, { start: "2027-01-01", end: "2027-01-03" });
    const a = client(app), b = client(app);
    const ja = await join(a, base, "A"), jb = await join(b, base, "B");
    await a.put(`${base}/participants/${ja.participant.id}/responses`, [{ date: "2027-01-01", state: "free", from: "16:00" }, { date: "2027-01-02", state: "free", to: "10:00" }]);
    await b.put(`${base}/participants/${jb.participant.id}/responses`, [{ date: "2027-01-01", state: "free", from: "14:00", to: "20:00" }, { date: "2027-01-02", state: "free", from: "11:00" }]);
    const days = (await org.get(base)).data.days;
    expect(days.find((d: any) => d.date === "2027-01-01").shared_window).toEqual({ from: "16:00", to: "20:00" });
    expect(days.find((d: any) => d.date === "2027-01-02").shared_window).toBeNull();
    expect(days.find((d: any) => d.date === "2027-01-03").shared_window).toBeUndefined();
  });

  it("sharedWindow maths", () => {
    expect(sharedWindow([{}, {}])).toBeUndefined();
    expect(sharedWindow([{ from: "09:00" }, {}])).toEqual({ from: "09:00", to: "24:00" });
    expect(sharedWindow([{ to: "09:00" }, { from: "09:00" }])).toBeNull();
  });
});

describe("A14 transport", () => {
  it("public transport and own way are counted; own way never shows names", async () => {
    const { app } = setup();
    const { org, base } = await makePlan(app, { show_results: false });
    const a = client(app), b = client(app);
    const ja = await join(a, base, "Pip"), jb = await join(b, base, "Quin");
    expect((await a.patch(`${base}/participants/${ja.participant.id}`, { ride: "public_transport" })).status).toBe(200);
    expect((await b.patch(`${base}/participants/${jb.participant.id}`, { ride: "own_way", postcode: "2000" })).status).toBe(200);
    const guest = (await client(app).get(base)).data.carpool.transport;
    expect(guest).toEqual({ public_transport: [], public_transport_count: 1, own_way_count: 1 });
    const o = (await org.get(base)).data;
    expect(o.carpool.transport.public_transport).toEqual([ja.participant.id]);
    expect(o.participants.find((p: any) => p.id === jb.participant.id).postcode).toBeNull();
    expect(o.participants.find((p: any) => p.id === jb.participant.id).ride).toBe("own_way");
    const other = (await a.get(base)).data;
    expect(other.participants.find((p: any) => p.id === jb.participant.id).ride).toBeNull();
  });
});

describe("A15 distinct stickers", () => {
  it("everyone on a plan gets a different colour and shape combination", async () => {
    const { app } = setup();
    const { org, base } = await makePlan(app);
    const names = ["Ann", "Ben", "Cat", "Dan", "Eve", "Fay", "Gus", "Hal", "Ivy", "Jo", "Kai", "Liv"];
    for (const n of names) await join(client(app), base, n);
    const ps = (await org.get(base)).data.participants;
    const combos = new Set(ps.map((p: any) => `${p.sticker.colour}|${p.sticker.shape}`));
    expect(combos.size).toBe(names.length);
    expect(new Set(ps.slice(0, 8).map((p: any) => p.sticker.colour)).size).toBe(8);
    expect(new Set(ps.map((p: any) => p.sticker.shape)).size).toBeGreaterThan(1);
  });
  it("a chosen shape sticks", async () => {
    const { app } = setup();
    const { base } = await makePlan(app);
    const f = client(app);
    const j = await join(f, base, "Mo");
    const r = await f.patch(`${base}/participants/${j.participant.id}`, { sticker: { kind: "initials", shape: "leaf" } });
    expect(r.status).toBe(200);
    expect((await f.get(base)).data.participants[0].sticker.shape).toBe("leaf");
  });
});

describe("A13 organiser picks the plan's parts", () => {
  it("switched-off parts are hidden from the view and refuse writes", async () => {
    const { app } = setup();
    const { org, base } = await makePlan(app, { features: { transport: false, board: false } });
    const v = (await org.get(base)).data;
    expect(v.plan.features).toEqual({ transport: false, bring_list: true, board: false, map: true, calendar: true, proposals: true });
    const f = client(app);
    const j = await join(f, base, "Uma");
    expect((await f.post(`${base}/notes`, { text: "hi" })).status).toBe(409);
    expect((await f.patch(`${base}/participants/${j.participant.id}`, { ride: "public_transport" })).status).toBe(409);
    expect((await f.post(`${base}/items`, { title: "Chips", list: "can_bring" })).status).toBe(201);
    expect((await org.patch(base, { features: { board: true } })).status).toBe(200);
    expect((await org.get(base)).data.plan.features.board).toBe(true);
    expect((await org.get(base)).data.plan.features.transport).toBe(false);
    expect((await f.post(`${base}/notes`, { text: "hi" })).status).toBe(201);
  });
});
