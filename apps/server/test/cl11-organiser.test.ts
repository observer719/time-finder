import { describe, expect, it } from "vitest";
import { client, join, makePlan, setup } from "./helpers";

describe("CL-11 organiser controls", () => {
  it("counts guests and distinct respondents per event on the dashboard", async () => {
    const { app } = setup();
    const { org, base, slug } = await makePlan(app);
    const other = await makePlan(app);
    const c = client(app);
    const { participant } = await join(c, base, "Alex");
    await join(client(app), base, "Bea");
    await c.put(base + "/participants/" + participant.id + "/responses", [
      { date: "2027-01-16", state: "free" }, { date: "2027-01-17", state: "maybe" },
    ]);
    const { data } = await org.get("/api/v1/plans");
    const totals = data.map((p: {slug:string; people:number; answered:number}) => [p.slug, p.people, p.answered]);
    expect(totals).toContainEqual([slug, 2, 1]);
    expect(totals).toContainEqual([other.slug, 0, 0]);
  });

  it("best days for three friends match the fixture, picking a day shows the banner data", async () => {
    const { app } = setup();
    const { base, org } = await makePlan(app);
    const answers: Record<string, [string, string][]> = {
      Alex: [["2027-01-16", "free"], ["2027-01-17", "maybe"], ["2027-01-23", "free"]],
      Bea: [["2027-01-16", "free"], ["2027-01-23", "maybe"]],
      Cam: [["2027-01-16", "free"], ["2027-01-17", "free"], ["2027-01-23", "busy"]],
    };
    for (const [name, days] of Object.entries(answers)) {
      const c = client(app);
      const j = await join(c, base, name);
      await c.put(`${base}/participants/${j.participant.id}/responses`, days.map(([date, state]) => ({ date, state })));
    }
    const best = await org.get(`${base}/best-days?limit=3`);
    expect(best.data.map((d: any) => d.date)).toEqual(["2027-01-16", "2027-01-23", "2027-01-17"]);
    expect(best.data[0].names.free.sort()).toEqual(["Alex", "Bea", "Cam"]);
    await org.patch(base, { chosen_date: "2027-01-16" });
    const v = await client(app).get(base);
    expect(v.data.plan.chosen_date).toBe("2027-01-16");
    expect(v.data.overview[0].date).toBe("2027-01-16");
    const ics = await client(app).get(`${base}/chosen.ics`);
    expect(await ics.res.text()).toContain("DTSTART;VALUE=DATE:20270116");
    expect((await org.patch(base, { chosen_date: "2027-03-01" })).status).toBe(400);
  });

  it("merging two profiles keeps the newest answer per day, pledges, notes and both devices", async () => {
    let t = Date.parse("2027-01-01T00:00:00Z");
    const { app } = setup({ now: () => new Date((t += 1000)) });
    const { base, org } = await makePlan(app, { features: { board: true } });
    const phone = client(app), laptop = client(app);
    const a = await join(phone, base, "Sam");
    const b = await join(laptop, base, "Sammy");
    await phone.put(`${base}/participants/${a.participant.id}/responses`, [{ date: "2027-01-16", state: "busy" }, { date: "2027-01-17", state: "free" }]);
    await laptop.put(`${base}/participants/${b.participant.id}/responses`, [{ date: "2027-01-16", state: "free" }, { date: "2027-01-18", state: "maybe" }]);
    const item = (await org.post(`${base}/items`, { title: "Esky", list: "can_bring" })).data.id;
    await laptop.put(`${base}/items/${item}/pledge`, { qty: 1 });
    await laptop.post(`${base}/notes`, { text: "from laptop" });
    const m = await org.post(`${base}/participants/merge`, { keep_id: a.participant.id, merge_id: b.participant.id, keep_name_from: b.participant.id });
    expect(m.status).toBe(200);
    expect(m.data.name).toBe("Sammy");
    const v = await org.get(base);
    expect(v.data.participants).toHaveLength(1);
    const days = Object.fromEntries(v.data.responses.map((r: any) => [r.date, r.state]));
    expect(days).toEqual({ "2027-01-16": "free", "2027-01-17": "free", "2027-01-18": "maybe" });
    expect(v.data.items[0].pledges[0].participant_id).toBe(a.participant.id);
    expect(v.data.notes[0].participant_id).toBe(a.participant.id);
    expect((await phone.get(base)).data.me.participant_ids).toEqual([a.participant.id]);
    expect((await laptop.get(base)).data.me.participant_ids).toEqual([a.participant.id]);
  });

  it("a new join on a locked plan = 423, existing friends can still edit; delete removes a profile", async () => {
    const { app } = setup();
    const { base, org } = await makePlan(app);
    const a = client(app);
    const j = await join(a, base, "Alex");
    await org.patch(base, { lock_joins: true });
    expect((await client(app).post(`${base}/participants`, { name: "Late" })).status).toBe(423);
    expect((await a.put(`${base}/participants/${j.participant.id}/responses`, [{ date: "2027-01-02", state: "free" }])).status).toBe(200);
    expect((await org.del(`${base}/participants/${j.participant.id}`)).status).toBe(200);
    expect((await org.get(base)).data.participants).toHaveLength(0);
  });

  it("organiser can add and remove dates, export CSV and delete the plan; friends can't", async () => {
    const { app } = setup();
    const { base, org } = await makePlan(app);
    const a = client(app);
    await join(a, base, "=cmd|' /C calc'!A0");
    expect((await a.post(`${base}/dates`, { dates: ["2027-02-01"] })).status).toBe(403);
    expect((await org.post(`${base}/dates`, { dates: ["2027-02-01"] })).data.dates).toContain("2027-02-01");
    expect((await org.del(`${base}/dates/2027-02-01`)).status).toBe(200);
    const csv = await (await org.get(`${base}/export.csv`)).res.text();
    expect(csv.split("\r\n")[1].startsWith("'=cmd")).toBe(true);
    expect((await a.del(base)).status).toBe(403);
    expect((await org.del(base)).status).toBe(200);
    expect((await org.get(base)).status).toBe(404);
  });
});

describe("A8 calendar feed", () => {
  it("is empty until a day is picked, then follows the chosen day", async () => {

    const { app } = setup();
    const { org, slug, base } = await makePlan(app);
    const anyone = client(app);
    const r = await anyone.get(`${base}/calendar.ics`);
    expect(r.status).toBe(200);
    let text = await r.res.text();
    expect(text).toContain("BEGIN:VCALENDAR");
    expect(text).toContain("REFRESH-INTERVAL;VALUE=DURATION:PT1H");
    expect(text).not.toContain("BEGIN:VEVENT");
    await org.patch(base, { chosen_date: "2027-01-09" });
    text = await (await anyone.get(`${base}/calendar.ics`)).res.text();
    expect(text).toContain("DTSTART;VALUE=DATE:20270109");
    const seq1 = Number(/SEQUENCE:(\d+)/.exec(text)![1]);
    const uid1 = /UID:(.*)/.exec(text)![1];
    await new Promise((ok) => setTimeout(ok, 1100));
    await org.patch(base, { chosen_date: "2027-01-16" });
    text = await (await anyone.get(`${base}/calendar.ics`)).res.text();
    expect(text).toContain("DTSTART;VALUE=DATE:20270116");
    expect(/UID:(.*)/.exec(text)![1]).toBe(uid1);
    expect(Number(/SEQUENCE:(\d+)/.exec(text)![1])).toBeGreaterThan(seq1);
    await org.patch(base, { chosen_date: null });
    text = await (await anyone.get(`${base}/calendar.ics`)).res.text();
    expect(text).not.toContain("BEGIN:VEVENT");
    expect(slug).toBeTruthy();
  });
});
