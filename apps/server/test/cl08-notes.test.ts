import { describe, expect, it } from "vitest";
import { client, join, makePlan, setup } from "./helpers";

describe("CL-08 sticky notes", () => {
  it("adds notes on a day or the board; 140-character cap", async () => {
    const { app } = setup();
    const { base } = await makePlan(app, { features: { board: true } });
    const a = client(app);
    await join(a, base, "Alex");
    expect((await a.post(`${base}/notes`, { text: "Can do after 3", date: "2027-01-16", colour: "pink" })).status).toBe(201);
    expect((await a.post(`${base}/notes`, { text: "Bring cash for parking" })).status).toBe(201);
    expect((await a.post(`${base}/notes`, { text: "x".repeat(141) })).status).toBe(400);
    expect((await a.post(`${base}/notes`, { text: "hi", date: "2027-03-01" })).status).toBe(400);
    expect((await a.post(`${base}/notes`, { text: "hi", colour: "neon" })).status).toBe(400);
    const v = await a.get(base);
    expect(v.data.notes.map((n: any) => n.date)).toEqual(["2027-01-16", null]);
  });

  it("needs a name first, and caps at 20 per person", async () => {
    const { app } = setup();
    const { base } = await makePlan(app, { features: { board: true } });
    expect((await client(app).post(`${base}/notes`, { text: "anon" })).status).toBe(403);
    const a = client(app);
    await join(a, base, "Alex");
    for (let i = 0; i < 20; i++) expect((await a.post(`${base}/notes`, { text: `n${i}` })).status).toBe(201);
    expect((await a.post(`${base}/notes`, { text: "21st" })).status).toBe(429);
  });

  it("the writer or the organiser can remove a note, nobody else", async () => {
    const { app } = setup();
    const { base, org } = await makePlan(app, { features: { board: true } });
    const a = client(app), b = client(app);
    await join(a, base, "Alex");
    await join(b, base, "Bea");
    const n1 = (await a.post(`${base}/notes`, { text: "one" })).data.id;
    const n2 = (await a.post(`${base}/notes`, { text: "two" })).data.id;
    expect((await b.del(`${base}/notes/${n1}`)).status).toBe(403);
    expect((await a.del(`${base}/notes/${n1}`)).status).toBe(200);
    expect((await org.del(`${base}/notes/${n2}`)).status).toBe(200);
    const on = (await org.post(`${base}/notes`, { text: "From the organiser" })).data;
    expect(on.participant_id).toBeNull();
    expect((await a.del(`${base}/notes/${on.id}`)).status).toBe(403);
  });

  it("the board is off by default, but notes on a day still work (A28)", async () => {
    const { app } = setup();
    const { base, org } = await makePlan(app);
    expect((await org.get(base)).data.plan.features.board).toBe(false);
    expect((await org.post(`${base}/notes`, { text: "General" })).status).toBe(409);
    const n = await org.post(`${base}/notes`, { text: "Bring hats", date: "2027-01-16" });
    expect(n.status).toBe(201);
    expect((await org.del(`${base}/notes/${(await org.get(base)).data.notes[0].id}`)).status).toBe(200);
  });
});
