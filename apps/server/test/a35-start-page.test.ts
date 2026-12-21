import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { client, makePlan, setup } from "./helpers";

const indexHtml = () => '<html><head><meta name="robots" content="noindex, nofollow, noarchive"><!--og--></head></html>';

describe("start page (A35)", () => {
  it("lets search engines see / and nothing else", async () => {
    const { s } = setup({ baseUrl: "https://tf141.uk" }), app = createApp(s, { indexHtml });
    const home = await app.request("/"), html = await home.text();
    expect(home.status).toBe(200);
    expect(home.headers.get("x-robots-tag")).toBe("noarchive");
    expect(html).not.toContain("noindex");
    expect(html).toContain("<title>Time Finder: find a day that works for everyone</title>");
    const { slug } = await makePlan(app);
    for (const path of ["/account", "/admin", "/admin/analytics", `/p/${slug}`, `/api/v1/plans/${slug}`, "/nope"]) {
      const r = await app.request(path);
      expect(r.headers.get("x-robots-tag")).toContain("noindex");
      if (r.headers.get("content-type")?.includes("html")) expect(await r.text()).toContain("noindex");
    }
    expect(await (await app.request("/robots.txt")).text()).toBe("User-agent: *\nAllow: /$\nAllow: /assets/\nDisallow: /\n");
  });

  it("stays hidden under a secret path", async () => {
    const { s } = setup({ baseUrl: "https://tf141.uk/Zq8Lm3Vx7Rt2Kp9W" }), app = createApp(s, { indexHtml });
    const r = await app.request("/Zq8Lm3Vx7Rt2Kp9W");
    expect(r.status).toBe(200);
    expect(r.headers.get("x-robots-tag")).toContain("noindex");
    expect(await r.text()).toContain("noindex");
    expect((await app.request("/")).status).toBe(404);
  });

  it("keeps error replies short", async () => {
    const { app } = setup(), { base } = await makePlan(app);
    const guest = client(app), j = await guest.post(`${base}/participants`, { name: "Sam" });
    const r = await guest.raw("PUT", `${base}/participants/${j.data.participant.id}/responses`, Array(9000).fill(0));
    expect(r.status).toBe(400);
    expect(JSON.stringify(r.json).length).toBeLessThan(2000);
  });
});
