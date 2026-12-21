import { describe, expect, it } from "vitest";
import { setup } from "./helpers";

describe("CL-01 scaffold", () => {
  it("GET /healthz = 200 with DB status", async () => {
    const { app } = setup();
    const res = await app.request("/healthz");
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, db: "ok", version: expect.any(String), schema: expect.stringMatching(/^\d{4}_/) });
  });
  it("root stays quiet and robots are told to go away", async () => {
    const { app } = setup();
    expect((await app.request("/")).status).toBe(404);
    expect(await (await app.request("/")).text()).not.toMatch(/llama/i);
    expect(await (await app.request("/robots.txt")).text()).toContain("Disallow: /");
  });
});
