import { describe, expect, it } from "vitest";
import { client, join, makePlan, setup } from "./helpers";

const PUT = (org: ReturnType<typeof client>, base: string, body: Record<string, unknown>) => org.put(`${base}/dates`, body);

describe("changing the date range", () => {
  it("extends freely, and new days start unanswered", async () => {
    const { app } = setup();
    const { org, base } = await makePlan(app, { start: "2027-01-10", end: "2027-01-12" });
    const guest = client(app);
    const j = await join(guest, base, "Sam");
    await guest.put(`${base}/participants/${j.participant.id}/responses`, [{ date: "2027-01-11", state: "free" }]);
    const r = await PUT(org, base, { start: "2027-01-08", end: "2027-01-15" });
    expect(r.status).toBe(200);
    expect(r.data).toMatchObject({ applied: true, preview: { remove: [], answers: 0 } });
    const v = (await org.get(base)).data;
    expect(v.plan.dates).toEqual(["2027-01-08", "2027-01-09", "2027-01-10", "2027-01-11", "2027-01-12", "2027-01-13", "2027-01-14", "2027-01-15"]);
    expect(v.responses.map((x: any) => x.date)).toEqual(["2027-01-11"]);
  });

  it("previews a shrink that would drop answers, and only applies it when confirmed", async () => {
    const { app } = setup();
    const { org, base } = await makePlan(app, { start: "2027-01-10", end: "2027-01-14" });
    const [a, b] = [client(app), client(app)];
    const ja = await join(a, base, "Ana"), jb = await join(b, base, "Ben");
    await a.put(`${base}/participants/${ja.participant.id}/responses`, [{ date: "2027-01-10", state: "free" }, { date: "2027-01-13", state: "free" }, { date: "2027-01-14", state: "maybe" }]);
    await b.put(`${base}/participants/${jb.participant.id}/responses`, [{ date: "2027-01-12", state: "free" }, { date: "2027-01-14", state: "free" }]);
    const body = { start: "2027-01-10", end: "2027-01-12" };
    const preview = await PUT(org, base, body);
    expect(preview.data).toMatchObject({ applied: false, preview: { remove: ["2027-01-13", "2027-01-14"], answers: 3, people: 2, unfinalise: false } });
    expect((await org.get(base)).data.plan.dates).toHaveLength(5);
    expect((await PUT(org, base, { ...body, confirm: true })).data.applied).toBe(true);
    const v = (await org.get(base)).data;
    expect(v.plan.dates).toEqual(["2027-01-10", "2027-01-11", "2027-01-12"]);
    expect(v.responses.map((x: any) => `${x.participant_id === ja.participant.id ? "A" : "B"}${x.date}`).sort()).toEqual(["A2027-01-10", "B2027-01-12"]);
  });

  it("shrinking past days nobody answered needs no confirmation", async () => {
    const { app } = setup();
    const { org, base } = await makePlan(app, { start: "2027-01-10", end: "2027-01-14" });
    const r = await PUT(org, base, { start: "2027-01-11", end: "2027-01-14" });
    expect(r.data).toMatchObject({ applied: true, preview: { remove: ["2027-01-10"], answers: 0 } });
  });

  it("unfinalises when the final day falls outside the new range", async () => {
    const { app } = setup();
    const { org, base } = await makePlan(app, { start: "2027-01-10", end: "2027-01-14" });
    await org.patch(base, { chosen_date: "2027-01-14" });
    const p = await PUT(org, base, { start: "2027-01-10", end: "2027-01-12" });
    expect(p.data).toMatchObject({ applied: false, preview: { unfinalise: true } });
    expect((await org.get(base)).data.plan.chosen_date).toBe("2027-01-14");
    await PUT(org, base, { start: "2027-01-10", end: "2027-01-12", confirm: true });
    expect((await org.get(base)).data.plan.chosen_date).toBeNull();
  });

  it("keeps a final day that stays inside the range", async () => {
    const { app } = setup();
    const { org, base } = await makePlan(app, { start: "2027-01-10", end: "2027-01-14" });
    await org.patch(base, { chosen_date: "2027-01-11" });
    expect((await PUT(org, base, { start: "2027-01-10", end: "2027-01-12" })).data.applied).toBe(true);
    expect((await org.get(base)).data.plan.chosen_date).toBe("2027-01-11");
  });

  it("keeps multi-day events long enough, and unfinalises a trip that loses a day", async () => {
    const { app } = setup();
    const { org, base } = await makePlan(app, { start: "2027-01-10", end: "2027-01-16", length_days: 3 });
    expect((await PUT(org, base, { start: "2027-01-10", end: "2027-01-11" })).status).toBe(400);
    await org.patch(base, { chosen_date: "2027-01-14" });
    const p = await PUT(org, base, { start: "2027-01-10", end: "2027-01-15" });
    expect(p.data).toMatchObject({ applied: false, preview: { remove: ["2027-01-16"], unfinalise: true } });
    expect((await PUT(org, base, { start: "2027-01-10", end: "2027-01-14", confirm: true })).data.applied).toBe(true);
    expect((await org.get(base)).data.plan.chosen_date).toBeNull();
  });

  it("rejects bad ranges and sets a maximum", async () => {
    const { app } = setup();
    const { org, base } = await makePlan(app, { start: "2027-01-10", end: "2027-01-14" });
    expect((await PUT(org, base, { start: "2027-01-14", end: "2027-01-10" })).status).toBe(400);
    expect((await PUT(org, base, { start: "2027-02-30", end: "2027-03-02" })).status).toBe(400);
    expect((await PUT(org, base, { start: "2027-01-01", end: "2027-12-31" })).status).toBe(400);
    expect((await org.get(base)).data.plan.dates).toHaveLength(5);
  });

  it("allows past dates, like creating a plan does", async () => {
    const { app } = setup();
    const { org, base } = await makePlan(app, { start: "2027-01-10", end: "2027-01-14" });
    expect((await PUT(org, base, { start: "2020-01-01", end: "2020-01-05" })).status).toBe(200);
  });

  it("applies a weekday filter to the new range", async () => {
    const { app } = setup();
    const { org, base } = await makePlan(app, { start: "2027-01-10", end: "2027-01-14" });
    await PUT(org, base, { start: "2027-01-10", end: "2027-01-24", weekdays: [6, 0] });
    expect((await org.get(base)).data.plan.dates).toEqual(["2027-01-10", "2027-01-16", "2027-01-17", "2027-01-23", "2027-01-24"]);
  });

  it("is organiser-only, and works on a password-locked plan once unlocked", async () => {
    const { app } = setup();
    const { org, base } = await makePlan(app, { start: "2027-01-10", end: "2027-01-14", password: "hunter22" });
    expect([401, 403]).toContain((await PUT(client(app), base, { start: "2027-01-10", end: "2027-01-20" })).status);
    expect((await PUT(org, base, { start: "2027-01-10", end: "2027-01-20" })).status).toBe(200);
  });
});
