import { beforeEach, describe, expect, it } from "vitest";
import { client, join, organiser, setup } from "./helpers";

describe("A48 events longer than a day", () => {
  let w: ReturnType<typeof setup>, org: Awaited<ReturnType<typeof organiser>>;
  beforeEach(async () => { w = setup(); org = await organiser(w.app); });
  const post = (extra: Record<string, unknown> = {}) => org.post("/api/v1/plans", { title: "Weekend away", start: "2027-01-28", end: "2027-02-08", length_days: 3, ...extra });
  const make = async (extra = {}) => { const r = await post(extra); expect(r.status).toBe(201); return `/api/v1/plans/${r.data.slug}`; };
  const plan = async (at: string) => (await org.get(at)).data;

  it("leaves one-day events exactly as they were", async () => {
    const at = await make({ length_days: undefined });
    const v = await plan(at);
    expect([v.plan.length_days, v.plan.start_on, v.runs]).toEqual([1, null, null]);
    await org.patch(at, { chosen_date: "2027-02-08" });
    expect((await plan(at)).plan).toMatchObject({ chosen_date: "2027-02-08", chosen_end: "2027-02-08" });
    expect((await org.get(`${at}/chosen.ics`)).status).toBe(200);
  });

  it("finalises a run, and puts every day of it in the calendar", async () => {
    const at = await make();
    const r = await org.patch(at, { chosen_date: "2027-01-30" });
    expect(r.data).toMatchObject({ chosen_date: "2027-01-30", chosen_end: "2027-02-01" });
    for (const file of ["chosen.ics", "calendar.ics"]) {
      const ics = await (await w.app.request(`${at}/${file}`)).text();
      expect(ics).toContain("DTSTART;VALUE=DATE:20270130");
      expect(ics).toContain("DTEND;VALUE=DATE:20270202"); // the day after the last one
    }
    expect((await org.get("/api/v1/plans")).data[0]).toMatchObject({ chosen_end: "2027-02-01", length_days: 3 });
    expect((await org.patch(at, { chosen_date: null })).data).toMatchObject({ chosen_date: null, chosen_end: null });
    for (const day of ["2027-02-07", "2027-02-08", "2027-03-01"]) expect((await org.patch(at, { chosen_date: day })).status).toBe(400);
  });

  it("unfinalises when the length, or a removed day, no longer fits", async () => {
    const at = await make();
    await org.patch(at, { chosen_date: "2027-02-06" });
    await org.patch(at, { length_days: 2 });
    expect((await plan(at)).plan).toMatchObject({ chosen_date: "2027-02-06", chosen_end: "2027-02-07" });
    await org.patch(at, { length_days: 4 });
    expect((await plan(at)).plan.chosen_date).toBeNull();
    await org.patch(at, { chosen_date: "2027-02-01" });
    await org.del(`${at}/dates/2027-02-04`);
    expect((await plan(at)).plan.chosen_date).toBeNull();
  });

  it("turns away lengths that can't fit", async () => {
    for (const bad of [{ length_days: 13 }, { length_days: 0 }, { length_days: 15 }, { length_days: 1.5 }, { weekdays: [0, 6] }, { start_on: 7 }, { end: "2027-01-31", start_on: 3 }])
      expect([bad, (await post(bad)).status]).toEqual([bad, 400]);
    const at = await make({ start_on: 5 });
    expect((await plan(at)).runs.map((r: { date: string }) => r.date)).toEqual(["2027-01-29", "2027-02-05"]);
    expect((await org.patch(at, { length_days: 12 })).status).toBe(400);
    await org.patch(at, { length_days: 1 });
    expect((await plan(at)).plan.start_on).toBeNull();
  });

  it("ranks runs, and hides names from guests when answers are private", async () => {
    const at = await make({ show_results: false }), sam = client(w.app);
    const j = await join(sam, at, "Sam");
    const days = ["2027-02-01", "2027-02-02", "2027-02-03"].map((date) => ({ date, state: "free" }));
    expect((await sam.put(`${at}/participants/${j.participant.id}/responses`, days)).status).toBe(200);
    const best = (await org.get(`${at}/best-days?limit=1`)).data[0];
    expect(best).toMatchObject({ date: "2027-02-01", end: "2027-02-03", free: 1, names: { free: ["Sam"] } });
    expect((await plan(at)).overview[0]).toMatchObject({ date: "2027-02-01", end: "2027-02-03" });
    expect((await client(w.app).get(at)).data.runs.some((r: object) => "people" in r)).toBe(false);
  });
});
