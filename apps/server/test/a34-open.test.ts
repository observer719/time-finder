import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { linksFrom } from "../src/routes/open";
import { makePlan, setup } from "./helpers";

const token = "aB3_-".repeat(8) + "xyz", seen: { code: string | null; ip: unknown }[] = [];
const gate = createServer((req, res) => {
  let body = "";
  req.on("data", (d) => (body += d)).on("end", () => {
    const code = new URLSearchParams(body).get("email");
    seen.push({ code, ip: req.headers["cf-connecting-ip"] });
    const page: Record<string, string> = {
      ">login": '<a href="https://auth.example.com/__auth/login" target="_blank" data-auto-open>x</a>',
      ">fern gully": `<li><a href="/${token}">Film &amp; notes.mkv</a></li>`,
      ">lock": "<p>Your email has been subscribed.</p>",
      ">unlock": "<p>Your email has been subscribed.</p>",
    };
    res.end(page[code ?? ""] ?? "<p>Please enter a valid email address.</p>");
  });
});
let url = "";
beforeAll(async () => { await new Promise<void>((ok) => gate.listen(0, "127.0.0.1", ok)); url = `http://127.0.0.1:${(gate.address() as AddressInfo).port}`; });
afterAll(() => void gate.close());

function world(codesUrl: string | null, rateLimits = false) {
  const base = setup({ baseUrl: "https://example.com", rateLimits });
  const app = createApp({ ...base.s, config: { ...base.s.config, codesUrl } });
  const open = async (code: unknown, ip = "1.1.1.1") => {
    const res = await app.request("/api/v1/open", { method: "POST", headers: { "content-type": "application/json", origin: "https://example.com", "cf-connecting-ip": ip }, body: JSON.stringify({ code }) });
    return { status: res.status, text: await res.text() };
  };
  return { ...base, app, open };
}

describe("invite code box (A34)", () => {
  it("opens a plan from its code, link or personal link, and passes none of them on", async () => {
    const w = world(url), plan = await makePlan(w.app), n = seen.length;
    for (const [code, go] of [[plan.slug, ""], [` https://example.com/p/${plan.slug}?welcome=1 `, ""], [`https://example.com/p/${plan.slug}/me/abc123`, "/me/abc123"]])
      expect(JSON.parse((await w.open(code)).text).data).toEqual({ go: `/p/${plan.slug}${go}`, links: [] });
    for (const code of ["nope", "sam@example.com", `https://evil.example/p/${plan.slug}`, "../admin"]) expect((await w.open(code)).status).toBe(404);
    expect(seen.length).toBe(n);
  });

  it("takes share-gate codes and passes the visitor's address on for its own limit", async () => {
    const w = world(url);
    expect(JSON.parse((await w.open(">login", "5.5.5.5")).text).data.links).toEqual([{ href: "https://auth.example.com/__auth/login", text: "Continue" }]);
    expect(seen.at(-1)).toEqual({ code: ">login", ip: "5.5.5.5" });
    expect(JSON.parse((await w.open(">fern gully")).text).data.links).toEqual([{ href: `/${token}`, text: "Film & notes.mkv" }]);
    expect(JSON.parse((await w.open(">lock")).text).data).toEqual({ go: null, links: [] });
  });

  it("gives a wrong code, a switched-off box and a share-gate that's down the same answer as a typo", async () => {
    const on = world(url), off = world(null), down = world("http://127.0.0.1:1");
    const typo = await on.open("nope");
    for (const r of [await on.open(">wrong"), await off.open(">login"), await down.open(">login")]) expect(r).toEqual(typo);
  });

  it("passes plain entries on only for the person unlocking", async () => {
    const w = world(url), n = seen.length;
    await w.open(">unlock", "6.6.6.6");
    await w.open("hello", "6.6.6.6");
    await w.open("hello", "7.7.7.7");
    expect(seen.slice(n).map((x) => x.code)).toEqual([">unlock", "hello"]);
  });

  it("drops any other address in share-gate's reply", () => {
    expect(linksFrom('<a href="javascript:alert(1)">a</a><a href="https://evilexample.com/">b</a><a href="http://auth.example.com/">c</a><a href="/short">d</a>', "https://example.com")).toEqual([]);
  });

  it("limits guessing", async () => {
    const w = world(url, true);
    for (let i = 0; i < 30; i++) expect((await w.open("nope", "9.9.9.9")).status).toBe(404);
    expect((await w.open("nope", "9.9.9.9")).status).toBe(429);
  });
});
