import { describe, expect, it } from "vitest";
import { client, join, makePlan, setup } from "./helpers";

describe("A25 carpool summary and nearest-driver suggestions", () => {
  it("suggests drivers with free seats to riders without one, and summarises", async () => {
    const { app } = setup();
    const { base } = await makePlan(app);
    const d1 = client(app), d2 = client(app), r = client(app), pt = client(app);
    const j1 = await join(d1, base, "Dan");
    const j2 = await join(d2, base, "Eve");
    const jr = await join(r, base, "Rae");
    const jp = await join(pt, base, "Pat");
    await d1.patch(`${base}/participants/${j1.participant.id}`, { ride: "driving", seats: 2, postcode: "2000" });
    await d2.patch(`${base}/participants/${j2.participant.id}`, { ride: "driving", seats: 1, postcode: "2750" });
    await r.patch(`${base}/participants/${jr.participant.id}`, { ride: "need_lift", postcode: "2010" });
    await pt.patch(`${base}/participants/${jp.participant.id}`, { ride: "public_transport" });
    let c = (await r.get(base)).data.carpool;
    expect(c.summary).toEqual({ driving: 2, seats_free: 3, need_lift: 1, public_transport: 1, own_way: 0 });
    const s = c.suggestions.find((x: any) => x.rider_id === jr.participant.id);
    expect(s.options.map((o: any) => o.driver_id)).toContain(j1.participant.id);
    expect(s.options[0].km_from_rider).toBeLessThan(10);
    expect((await r.put(`${base}/carpool/${j1.participant.id}`, {})).status).toBe(200);
    c = (await r.get(base)).data.carpool;
    expect(c.suggestions.find((x: any) => x.rider_id === jr.participant.id)).toBeUndefined();
    expect(c.summary).toMatchObject({ seats_free: 2, need_lift: 0 });
  });
});
