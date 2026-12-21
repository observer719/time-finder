import { describe, expect, it } from "vitest";
import { client, join, makePlan, setup } from "./helpers";

describe("CL-05 save responses", () => {
  it("owner replaces their answers; no row = unknown", async () => {
    const { app } = setup();
    const { base } = await makePlan(app);
    const a = client(app);
    const j = await join(a, base, "Alex");
    const url = `${base}/participants/${j.participant.id}/responses`;
    await a.put(url, [{ date: "2027-01-16", state: "free" }, { date: "2027-01-17", state: "maybe", note: "after 3" }]);
    let v = await a.get(base);
    expect(v.data.responses).toHaveLength(2);
    await a.put(url, [{ date: "2027-01-17", state: "busy" }]);
    v = await a.get(base);
    expect(v.data.responses).toEqual([expect.objectContaining({ date: "2027-01-17", state: "busy" })]);
    expect(v.data.days.find((d: any) => d.date === "2027-01-16").unknown).toBe(1);
  });

  it("another device = 403, organiser can save", async () => {
    const { app } = setup();
    const { base, secret } = await makePlan(app);
    const j = await join(client(app), base, "Alex");
    const url = `${base}/participants/${j.participant.id}/responses`;
    expect((await client(app).put(url, [{ date: "2027-01-16", state: "free" }])).status).toBe(403);
    expect((await client(app).put(url, [{ date: "2027-01-16", state: "free" }], { "x-admin-secret": secret })).status).toBe(200);
  });

  it("If-Match with a stale version = 409", async () => {
    const { app } = setup();
    const { base } = await makePlan(app);
    const a = client(app), laptop = client(app);
    const j = await join(a, base, "Alex");
    await laptop.get(new URL(j.edit_link).pathname);
    const url = `${base}/participants/${j.participant.id}/responses`;
    const v0 = j.participant.updated_at;
    const r1 = await a.put(url, [{ date: "2027-01-16", state: "free" }], { "if-match": `"${v0}"` });
    expect(r1.status).toBe(200);
    expect((await laptop.put(url, [{ date: "2027-01-16", state: "busy" }], { "if-match": `"${v0}"` })).status).toBe(409);
    expect((await laptop.put(url, [{ date: "2027-01-16", state: "busy" }], { "if-match": `"${r1.data.updated_at}"` })).status).toBe(200);
  });

  it("rejects days outside the plan, bad states and long notes", async () => {
    const { app } = setup();
    const { base } = await makePlan(app);
    const a = client(app);
    const j = await join(a, base, "Alex");
    const url = `${base}/participants/${j.participant.id}/responses`;
    expect((await a.put(url, [{ date: "2027-02-16", state: "free" }])).status).toBe(400);
    expect((await a.put(url, [{ date: "2027-01-16", state: "keen" }])).status).toBe(400);
    expect((await a.put(url, [{ date: "2027-01-16", state: "free", note: "x".repeat(81) }])).status).toBe(400);
  });

  it("a closed or edit-locked plan is read-only for friends", async () => {
    const { app } = setup({ now: () => new Date("2027-01-10T00:00:00Z") });
    const { base, org } = await makePlan(app);
    const a = client(app);
    const j = await join(a, base, "Alex");
    const url = `${base}/participants/${j.participant.id}/responses`;
    await org.patch(base, { lock_edits: true });
    expect((await a.put(url, [])).status).toBe(423);
    await org.patch(base, { lock_edits: false, close_on: "2027-01-05" });
    expect((await a.put(url, [])).status).toBe(423);
    expect((await a.get(base)).data.plan.closed).toBe(true);
  });
});
