import { describe, expect, it } from "vitest";
import { client, join, makePlan, setup } from "./helpers";

describe("CL-09 Most wanted and Can you bring", () => {
  it("organiser adds to both, friends only to Can you bring", async () => {
    const { app } = setup();
    const { base, org } = await makePlan(app, { most_wanted: ["BBQ"] });
    const a = client(app);
    await join(a, base, "Alex");
    expect((await org.post(`${base}/items`, { title: "Speaker", list: "most_wanted" })).status).toBe(201);
    expect((await a.post(`${base}/items`, { title: "A car", list: "most_wanted" })).status).toBe(403);
    expect((await a.post(`${base}/items`, { title: "Snacks", list: "can_bring" })).status).toBe(201);
    expect((await a.post(`${base}/items`, { title: "x".repeat(61) })).status).toBe(400);
    const v = await a.get(base);
    expect(v.data.items.map((i: any) => `${i.list}:${i.title}`)).toEqual(["can_bring:Snacks", "most_wanted:BBQ", "most_wanted:Speaker"]);
  });

  it("pledges sum correctly; still needed until covered; take-back works", async () => {
    const { app } = setup();
    const { base, org } = await makePlan(app);
    const a = client(app), b = client(app);
    const ja = await join(a, base, "Alex");
    await join(b, base, "Bea");
    const chairs = (await org.post(`${base}/items`, { title: "Folding chairs", qty_needed: 6, list: "can_bring" })).data.id;
    let it = (await a.put(`${base}/items/${chairs}/pledge`, { qty: 2 })).data;
    expect(it).toMatchObject({ pledged: 2, covered: false, still_needed: 4 });
    it = (await b.put(`${base}/items/${chairs}/pledge`, { qty: 4 })).data;
    expect(it).toMatchObject({ pledged: 6, covered: true, still_needed: 0 });
    expect(it.pledges.map((p: any) => p.participant_id)).toContain(ja.participant.id);
    it = (await a.put(`${base}/items/${chairs}/pledge`, { qty: 0 })).data;
    expect(it).toMatchObject({ pledged: 4, covered: false });
    const bbq = (await org.post(`${base}/items`, { title: "BBQ", list: "most_wanted" })).data.id;
    expect((await a.put(`${base}/items/${bbq}/pledge`, { qty: 1 })).data.covered).toBe(true);
  });

  it("adder can remove their item only while nobody has pledged; organiser can move and rename", async () => {
    const { app } = setup();
    const { base, org } = await makePlan(app);
    const a = client(app), b = client(app);
    await join(a, base, "Alex");
    await join(b, base, "Bea");
    const i1 = (await a.post(`${base}/items`, { title: "Footy" })).data.id;
    const i2 = (await a.post(`${base}/items`, { title: "Esky" })).data.id;
    expect((await b.del(`${base}/items/${i1}`)).status).toBe(403);
    expect((await a.del(`${base}/items/${i1}`)).status).toBe(200);
    await b.put(`${base}/items/${i2}/pledge`, { qty: 1 });
    expect((await a.del(`${base}/items/${i2}`)).status).toBe(403);
    expect((await a.patch(`${base}/items/${i2}`, { title: "Big esky" })).status).toBe(403);
    expect((await org.patch(`${base}/items/${i2}`, { title: "Big esky", list: "most_wanted" })).data).toMatchObject({ title: "Big esky", list: "most_wanted" });
    expect((await org.del(`${base}/items/${i2}`)).status).toBe(200);
  });
});
