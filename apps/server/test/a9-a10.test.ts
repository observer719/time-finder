import { describe, expect, it } from "vitest";
import { client, join, makePlan, setup } from "./helpers";

describe("A9 distance estimate", () => {
  it("estimates from a postcode to the plan's place, and stores nothing", async () => {
    const { app } = setup();
    const { base } = await makePlan(app); // Cronulla Beach, Cronulla NSW
    const anyone = client(app);
    const r = await anyone.get(`${base}/distance?postcode=2000`);
    expect(r.status).toBe(200);
    expect(r.data.locality).toBeTruthy();
    expect(r.data.straight_km).toBeGreaterThan(15);
    expect(r.data.straight_km).toBeLessThan(30);
    expect(r.data.road_km).toBeGreaterThan(r.data.straight_km);
    expect(r.data.drive_min).toBeGreaterThan(0);
    expect((await anyone.get(`${base}/distance?postcode=12`)).status).toBe(400);
    expect((await anyone.get(`${base}/distance?postcode=0001`)).status).toBe(404);
  });
  it("says so when the plan has no place", async () => {
    const { app } = setup();
    const { base } = await makePlan(app, { location_name: undefined, location_address: undefined });
    expect((await client(app).get(`${base}/distance?postcode=2000`)).status).toBe(404);
  });
  it("adds a distance to each map bubble", async () => {
    const { app } = setup();
    const { base } = await makePlan(app);
    const f = client(app);
    const j = await join(f, base, "Sam");
    await f.patch(`${base}/participants/${j.participant.id}`, { ride: "driving", seats: 3, postcode: "2000" });
    const v = await f.get(base);
    expect(v.data.carpool.map.bubbles[0].distance.road_km).toBeGreaterThan(20);
  });
});

describe("A10 can't make it", () => {
  it("joining with declined marks every day busy and shows as declined", async () => {
    const { app } = setup();
    const { org, base } = await makePlan(app, { start: "2027-01-01", end: "2027-01-05" });
    const f = client(app);
    const r = await f.post(`${base}/participants`, { name: "Kim", declined: true });
    expect(r.status).toBe(201);
    const v = (await org.get(base)).data;
    const kim = v.participants.find((p: any) => p.name === "Kim");
    expect(kim.declined).toBe(true);
    expect(kim.answered).toBe(true);
    const mine = v.responses.filter((x: any) => x.participant_id === kim.id);
    expect(mine).toHaveLength(5);
    expect(mine.every((x: any) => x.state === "busy")).toBe(true);
  });
  it("can decline later and undo, and picking a free day clears it", async () => {
    const { app } = setup();
    const { base } = await makePlan(app, { start: "2027-01-01", end: "2027-01-03" });
    const f = client(app);
    const j = await join(f, base, "Lee");
    await f.patch(`${base}/participants/${j.participant.id}`, { ride: "driving", seats: 2, postcode: "2000" });
    const d = await f.patch(`${base}/participants/${j.participant.id}`, { declined: true });
    expect(d.status).toBe(200);
    expect(d.data.declined ?? d.data.participant?.declined).toBe(true);
    let v = (await f.get(base)).data;
    expect(v.carpool.drivers).toHaveLength(0);
    const me = v.participants.find((p: any) => p.id === j.participant.id);
    const put = await f.put(`${base}/participants/${me.id}/responses`, [{ date: "2027-01-02", state: "free" }]);
    expect(put.status).toBe(200);
    v = (await f.get(base)).data;
    expect(v.participants.find((p: any) => p.id === me.id).declined).toBe(false);
  });
  it("A24: declining releases their bring-list pledges so items show as needed again", async () => {
    const { app } = setup();
    const { base, org } = await makePlan(app, { start: "2027-01-01", end: "2027-01-03" });
    const f = client(app);
    const j = await join(f, base, "Dee");
    const drinks = (await org.post(`${base}/items`, { title: "Drinks", list: "most_wanted" })).data.id;
    let it = (await f.put(`${base}/items/${drinks}/pledge`, { qty: 1 })).data;
    expect(it.covered).toBe(true);
    expect((await f.patch(`${base}/participants/${j.participant.id}`, { declined: true })).status).toBe(200);
    it = (await f.get(base)).data.items.find((i: any) => i.id === drinks);
    expect(it.pledges).toHaveLength(0);
    expect(it.covered).toBe(false);
  });
});
