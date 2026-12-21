import { describe, expect, it } from "vitest";
import { client, makePlan, setup } from "./helpers";

const SPOT = { lat: -34.05511, lon: 151.15499 };

describe("the plan's pin (A31)", () => {
  it("is used for the map and distances, anywhere in the world", async () => {
    const { app } = setup();
    const { base } = await makePlan(app, { location_name: "Tour Eiffel", location_pin: { lat: 48.8584, lon: 2.2945 } });
    const d = (await client(app).get(base)).data;
    expect(d.plan).toMatchObject({ location_point: { lat: 48.8584, lon: 2.2945 }, location_pinned: true });
    expect(d.carpool.map.destination).toEqual({ lat: 48.8584, lon: 2.2945, label: "Tour Eiffel" });
    const far = (await client(app).get(`${base}/distance?postcode=2000`)).data;
    expect(far.to).toBe("Tour Eiffel");
  });

  it("stays when the words are saved unchanged, and goes when only the words change", async () => {
    const { app } = setup();
    const { org, base } = await makePlan(app, { location_name: "Beach", location_address: "Cronulla NSW 2230", location_pin: SPOT });
    const plan = async () => (await org.get(base)).data.plan;
    await org.patch(base, { title: "New title" });
    await org.patch(base, { location_name: "Beach", location_address: "Cronulla NSW 2230" });
    expect(await plan()).toMatchObject({ location_point: SPOT, location_pinned: true });
    await org.patch(base, { location_name: "The far car park", location_pin: SPOT });
    expect((await plan()).location_pinned).toBe(true);
    await org.patch(base, { location_name: "Beach" });
    const p = await plan();
    expect(p.location_pinned).toBe(false);
    expect(p.location_point).not.toBeNull();
    expect(p.location_point).not.toEqual(SPOT);
  });

  it("can be removed, and only the organiser can set it", async () => {
    const { app } = setup();
    const { org, base } = await makePlan(app, { location_name: "Zzyzx", location_address: "", location_pin: SPOT });
    expect([401, 403]).toContain((await client(app).patch(base, { location_pin: { lat: 0, lon: 0 } })).status);
    await org.patch(base, { location_pin: null });
    expect((await org.get(base)).data.plan).toMatchObject({ location_point: null, location_pinned: false });
  });

  it("refuses points that aren't on Earth", async () => {
    const { app } = setup();
    const { org, base } = await makePlan(app);
    for (const location_pin of [{ lat: 91, lon: 0 }, { lat: 0, lon: 181 }, { lat: "1", lon: 2 }, { lat: 1 }]) expect((await org.patch(base, { location_pin })).status).toBe(400);
  });
});
