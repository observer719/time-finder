import { describe, expect, it } from "vitest";
import { client, join, makePlan, setup } from "./helpers";

describe("CL-10 location and carpool", () => {
  it("finds a map point for the plan's location from the bundled postcode table", async () => {
    const { app } = setup();
    const { base } = await makePlan(app);
    const v = await client(app).get(base);
    expect(v.data.plan.location_point.lat).toBeCloseTo(-34.08, 1);
    expect(v.data.carpool.map.destination.label).toBe("Cronulla Beach");
  });

  it("validates postcodes: 4 digits and must exist", async () => {
    const { app } = setup();
    const { base } = await makePlan(app);
    const a = client(app);
    const j = await join(a, base, "Sam");
    const url = `${base}/participants/${j.participant.id}`;
    expect((await a.patch(url, { ride: "driving", seats: 3, postcode: "256" })).status).toBe(400);
    expect((await a.patch(url, { ride: "driving", seats: 3, postcode: "0000" })).status).toBe(400);
    expect((await a.patch(url, { ride: "driving", seats: 3 })).status).toBe(400);
    expect((await a.patch(url, { ride: "driving", seats: 8, postcode: "2560" })).status).toBe(400);
    expect((await a.patch(url, { ride: "driving", seats: 3, postcode: "2560" })).data).toMatchObject({ ride: "driving", seats: 3, postcode: "2560" });
    expect((await a.patch(url, { ride: "own_way" })).data).toMatchObject({ ride: "own_way", seats: null, postcode: null });
  });

  it("three friends in 2560 make one bubble showing ×3", async () => {
    const { app } = setup();
    const { base } = await makePlan(app);
    for (const [name, ride] of [["A", "driving"], ["B", "need_lift"], ["C", "need_lift"]] as const) {
      const c = client(app);
      const j = await join(c, base, name);
      await c.patch(`${base}/participants/${j.participant.id}`, { ride, seats: ride === "driving" ? 2 : undefined, postcode: "2560" });
    }
    const other = client(app);
    const o = await join(other, base, "D");
    await other.patch(`${base}/participants/${o.participant.id}`, { ride: "own_way" });
    const v = await other.get(base);
    expect(v.data.carpool.map.bubbles).toHaveLength(1);
    expect(v.data.carpool.map.bubbles[0]).toMatchObject({ postcode: "2560", count: 3, driving: 1, need_lift: 2 });
  });

  it("hop in, full car = 409, joining a second car moves the rider, leave and offer a ride", async () => {
    const { app } = setup();
    const { base } = await makePlan(app);
    const mk = async (name: string, patch: object) => {
      const c = client(app);
      const j = await join(c, base, name);
      if (Object.keys(patch).length) await c.patch(`${base}/participants/${j.participant.id}`, patch);
      return { c, id: j.participant.id };
    };
    const sam = await mk("Sam", { ride: "driving", seats: 2, postcode: "2560" });
    const priya = await mk("Priya", { ride: "driving", seats: 3, postcode: "2150" });
    const r1 = await mk("Rider One", { ride: "need_lift", postcode: "2560" });
    const r2 = await mk("Rider Two", { ride: "need_lift", postcode: "2560" });
    const r3 = await mk("Rider Three", { ride: "need_lift", postcode: "2150" });

    expect((await r1.c.put(`${base}/carpool/${sam.id}`)).status).toBe(200);
    expect((await r2.c.put(`${base}/carpool/${sam.id}`)).status).toBe(200);
    const full = await r3.c.put(`${base}/carpool/${sam.id}`);
    expect(full.status).toBe(409);
    expect(full.error.code).toBe("car_full");

    // Joining Priya's car moves Rider Two out of Sam's.
    const moved = await r2.c.put(`${base}/carpool/${priya.id}`);
    const cars = Object.fromEntries(moved.data.drivers.map((d: any) => [d.id, d]));
    expect(cars[sam.id].riders).toEqual([r1.id]);
    expect(cars[priya.id].riders).toEqual([r2.id]);
    expect(cars[sam.id].seats_left).toBe(1);

    // Driver offers a ride to Rider Three.
    expect((await sam.c.put(`${base}/carpool/${sam.id}`, { rider_id: r3.id })).status).toBe(200);
    // A stranger can't move people around.
    expect((await r1.c.put(`${base}/carpool/${priya.id}`, { rider_id: r3.id })).status).toBe(403);
    // Driver takes someone out; rider leaves.
    expect((await sam.c.del(`${base}/carpool/${sam.id}/riders/${r3.id}`)).status).toBe(200);
    const left = await r1.c.del(`${base}/carpool/${sam.id}/riders/${r1.id}`);
    expect(left.data.drivers.find((d: any) => d.id === sam.id).riders).toEqual([]);
    expect(left.data.still_need_lift.sort()).toEqual([r1.id, r3.id].sort());
  });

  it("can't shrink a car below its riders; leaving driving empties the car", async () => {
    const { app } = setup();
    const { base } = await makePlan(app);
    const d = client(app), r = client(app);
    const jd = await join(d, base, "Driver");
    const jr = await join(r, base, "Rider");
    await d.patch(`${base}/participants/${jd.participant.id}`, { ride: "driving", seats: 2, postcode: "2560" });
    await r.patch(`${base}/participants/${jr.participant.id}`, { ride: "need_lift", postcode: "2560" });
    await r.put(`${base}/carpool/${jd.participant.id}`);
    await d.patch(`${base}/participants/${jd.participant.id}`, { seats: 1 });
    expect((await d.get(base)).data.carpool.drivers[0].seats).toBe(1);
    const second = client(app);
    const js = await join(second, base, "Second");
    await second.patch(`${base}/participants/${js.participant.id}`, { ride: "need_lift", postcode: "2560" });
    expect((await second.put(`${base}/carpool/${jd.participant.id}`)).status).toBe(409);
    expect((await d.patch(`${base}/participants/${jd.participant.id}`, { ride: "need_lift" })).status).toBe(200);
    expect((await d.get(base)).data.carpool.drivers).toHaveLength(0);
  });

  it("bubbles list people only when results are shared", async () => {
    const { app } = setup();
    const { base } = await makePlan(app, { show_results: false });
    const c = client(app);
    const j = await join(c, base, "A");
    await c.patch(`${base}/participants/${j.participant.id}`, { ride: "need_lift", postcode: "2560" });
    expect((await client(app).get(base)).data.carpool.map.bubbles[0].people).toBeUndefined();
  });
});
