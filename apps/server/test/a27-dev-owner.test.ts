import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { configFromEnv } from "../src/config";
import { client, makePlan, setup } from "./helpers";

const ON = { TF_DEV_LOGIN: "1", BASE_URL: "http://localhost:8788/x", HOST: "127.0.0.1" };

describe("local-only owner sign-in (A27)", () => {
  it("is on only when asked for, on localhost, and listening on this computer alone", () => {
    expect(configFromEnv(ON).devLogin).toBe(true);
    for (const over of [{ TF_DEV_LOGIN: undefined }, { TF_DEV_LOGIN: "true" }, { BASE_URL: "https://tf141.uk/x" }, { BASE_URL: "https://localhost.tf141.uk" }, { HOST: "0.0.0.0" }, { HOST: undefined }, { NODE_ENV: "production", SESSION_SECRET: "x" }])
      expect(configFromEnv({ ...ON, ...over }).devLogin, JSON.stringify(over)).toBe(false);
  });
  it("signs in and opens the plan when on, and is a 404 when off", async () => {
    const { app, s } = setup();
    const { slug, base } = await makePlan(app);
    const off = client(app);
    expect((await off.get(`/dev/owner/${slug}`)).status).toBe(404);
    expect((await off.get("/api/v1/admin/session")).data.admin).toBe(false);

    const c = client(createApp({ ...s, config: { ...s.config, devLogin: true } }));
    expect((await c.get("/dev/owner/AAAAAAAAAAAAAAAA")).status).toBe(404);
    expect(c.jar.size).toBe(0);
    const r = await c.get(`/dev/owner/${slug}`);
    expect([r.status, r.res.headers.get("location")]).toEqual([302, `/p/${slug}`]);
    expect((await c.get(base)).data.admin).toBe(true);
  });
});
