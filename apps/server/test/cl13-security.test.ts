import { describe, expect, it } from "vitest";
import { client, makePlan, setup } from "./helpers";

describe("CL-13 security middleware and rate limits", () => {
  it("sends CSP, no-referrer, noindex/noarchive and no-store", async () => {
    const { app } = setup();
    const res = await app.request("/healthz");
    expect(res.headers.get("content-security-policy")).toContain("default-src 'self'");
    expect(res.headers.get("content-security-policy")).toContain("script-src 'self'");
    expect(res.headers.get("referrer-policy")).toBe("no-referrer");
    expect(res.headers.get("x-robots-tag")).toContain("noindex");
    expect(res.headers.get("x-robots-tag")).toContain("noarchive");
    const { base } = await makePlan(app);
    expect((await client(app).get(base)).res.headers.get("cache-control")).toBe("no-store");
  });

  it("11th join from one IP in an hour = 429", async () => {
    const { app } = setup({ rateLimits: true });
    const { base } = await makePlan(app);
    const c = client(app, { "cf-connecting-ip": "198.51.100.9" });
    for (let i = 0; i < 10; i++) expect((await c.post(`${base}/participants`, { name: `P${i}` })).status).toBe(201);
    const r = await c.post(`${base}/participants`, { name: "P10" });
    expect(r.status).toBe(429);
    expect(r.error.code).toBe("rate_limited");
    expect((await client(app, { "cf-connecting-ip": "198.51.100.10" }).post(`${base}/participants`, { name: "Other" })).status).toBe(201);
  });

  it("oversized body = 413", async () => {
    const { app } = setup();
    const { base } = await makePlan(app);
    const r = await client(app).raw("POST", `${base}/notes`, JSON.stringify({ text: "x".repeat(40 * 1024) }), { "content-length": String(40 * 1024 + 12) });
    expect(r.status).toBe(413);
  });

  it("blocks cross-site writes", async () => {
    const { app } = setup();
    const { base } = await makePlan(app);
    expect((await client(app, { origin: "https://evil.example" }).post(`${base}/participants`, { name: "X" })).status).toBe(403);
  });

  it("21st edit-link open from one IP in an hour = 429", async () => {
    const { app } = setup({ rateLimits: true });
    const { slug } = await makePlan(app);
    const c = client(app, { "cf-connecting-ip": "198.51.100.20" });
    for (let i = 0; i < 20; i++) expect((await c.get(`/p/${slug}/me/AAAAAAAAAAAAAAAAAAAAAA`)).status).toBe(404);
    expect((await c.get(`/p/${slug}/me/AAAAAAAAAAAAAAAAAAAAAA`)).status).toBe(429);
  });

  it("organiser login is rate limited and wrong tokens fail", async () => {
    const { app } = setup({ rateLimits: true });
    const c = client(app, { "cf-connecting-ip": "198.51.100.30" });
    for (let i = 0; i < 10; i++) expect((await c.post("/api/v1/admin/session", { token: "wrong" })).status).toBe(401);
    expect((await c.post("/api/v1/admin/session", { token: "wrong" })).status).toBe(429);
  });
});
