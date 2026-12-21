import { describe, expect, it } from "vitest";
import { BOOT, client, setup } from "./helpers";

const P = "/k7Qx2mP9vR4tZ8wL";

describe("served under a secret path on the main domain", () => {
  it("answers only under the path, and scopes cookies to it", async () => {
    const { app } = setup({ baseUrl: `https://tf141.uk${P}` });
    expect((await app.request("/healthz")).status).toBe(404);
    expect((await app.request("/api/v1/admin/session")).status).toBe(404);
    expect((await app.request(`${P}/healthz`)).status).toBe(200);
    const org = client(app);
    const login = await org.raw("POST", `${P}/api/v1/admin/session`, { token: BOOT });
    expect(login.status).toBe(200);
    expect(login.res.headers.getSetCookie().join(";")).toContain(`Path=${P}`);
    const r = await org.post(`${P}/api/v1/plans`, { title: "Beach day", start: "2027-01-01", end: "2027-01-31" });
    expect(r.data.links.public).toBe(`https://tf141.uk${P}/p/beach-day-${r.data.slug}`);
    const friend = client(app);
    const j = await friend.raw("POST", `${P}/api/v1/plans/${r.data.slug}/participants`, { name: "Alex" });
    expect(j.res.headers.getSetCookie().join(";")).toContain(`Path=${P}`);
    expect(j.data.edit_link.startsWith(`https://tf141.uk${P}/p/`)).toBe(true);
    const claim = await client(app).get(new URL(j.data.edit_link).pathname);
    expect(claim.res.headers.get("location")).toBe(`${P}/p/${r.data.slug}?welcome=1`);
    // Errors under the path still come back as JSON with security headers.
    const nf = await app.request(`${P}/api/v1/plans/AAAAAAAAAAAAAAAA`);
    expect(nf.status).toBe(404);
    expect(nf.headers.get("x-robots-tag")).toContain("noindex");
    expect((await app.request("/anything")).headers.get("x-robots-tag")).toContain("noindex");
  });
});

describe("organiser passkeys", () => {
  it("registration needs an organiser session; passkey login needs a registered key", async () => {
    const { app } = setup({ baseUrl: "https://tf141.uk/x1" });
    const anon = client(app);
    expect((await anon.post("/x1/api/v1/admin/passkeys/options")).status).toBe(401);
    expect((await anon.post("/x1/api/v1/admin/login/options")).status).toBe(403);
    const org = client(app);
    await org.post("/x1/api/v1/admin/session", { token: BOOT });
    const opts = await org.post("/x1/api/v1/admin/passkeys/options");
    expect(opts.status).toBe(200);
    expect(opts.data.rp.id).toBe("tf141.uk");
    expect(opts.data.authenticatorSelection.userVerification).toBe("required");
    // A forged response is rejected.
    expect((await org.post("/x1/api/v1/admin/passkeys", { response: { id: "x", rawId: "x", type: "public-key", response: {} } })).status).toBe(400);
    expect((await anon.post("/x1/api/v1/admin/login", { response: { id: "x" } })).status).toBe(401);
  });
});

describe("A7 one link for organiser and friends", () => {
  it("gives the same link for both, and redirects old organiser links", async () => {
    const { app } = setup({ baseUrl: `https://tf141.uk${P}` });
    const org = client(app);
    await org.raw("POST", `${P}/api/v1/admin/session`, { token: BOOT });
    const r = await org.post(`${P}/api/v1/plans`, { title: "Beach day", start: "2027-01-01", end: "2027-01-31" });
    expect(r.data.links.admin).toBe(r.data.links.public);
    expect(r.data.links.public).not.toContain("#");
    const a = await app.request(`${P}/a/${r.data.slug}`);
    expect(a.status).toBe(301);
    expect(a.headers.get("location")).toBe(`${P}/p/${r.data.slug}?tab=edit`);
  });
});
