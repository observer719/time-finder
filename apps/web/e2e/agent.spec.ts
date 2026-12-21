import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { makePlan } from "./helpers";
import { BASE } from "../../../playwright.config";

const OUT = process.env.OUT;

test("A38: connect your own agent, then allow changes one event at a time", async ({ browser }) => {
  const plan = await makePlan({ end: "2027-01-10" });
  const ctx = await browser.newContext({ viewport: { width: 1190, height: 900 }, deviceScaleFactor: OUT ? 2 : 1 }), page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", { options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  page.on("dialog", (d) => d.accept());
  await page.goto(`${BASE}/account`);
  await page.getByLabel("Display name").fill("Sam");
  await page.getByRole("button", { name: "Create free account" }).click();
  await page.getByRole("button", { name: "Skip" }).click();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const card = page.getByRole("region", { name: "Connect your AI agent" });
  await expect(card.getByText("Off", { exact: true })).toBeVisible();
  await card.getByRole("button", { name: "Turn on and make a link" }).click();
  const sheet = page.getByRole("dialog", { name: "Give this to your agent" });
  const link = (await sheet.locator(".linkbox code").textContent())!;
  expect(link).toMatch(/\/ai\/u_[0-9A-Za-z]{43}$/);
  // A picture must never show a working link, so it's blanked first.
  if (OUT) { await sheet.evaluate((e) => { e.querySelectorAll("code, pre").forEach((x) => { x.textContent = x.textContent!.replace(/u_[0-9A-Za-z]{43}/g, "u_…"); }); }); await page.screenshot({ path: `${OUT}/agent-link.png` }); }
  await sheet.getByRole("button", { name: "Close" }).click();

  const token = link.split("/ai/")[1];
  const call = async (name: string, args: object) => {
    const r = await page.request.post(`${BASE}/mcp/${token}`, { headers: { accept: "application/json, text/event-stream" }, data: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } } });
    return (await r.json()).result as { isError?: boolean; content: { text: string }[] };
  };
  expect((await call("join_event", { event: plan.slug, name: "Kim", days: [{ day: "2027-01-02", answer: "free" }] })).isError).toBeFalsy();
  const change = () => call("set_my_days", { event: plan.slug, days: [{ day: "2027-01-03", answer: "maybe" }] });
  const refused = await change();
  expect(refused.isError).toBe(true);
  expect(refused.content[0].text).toContain(`/p/${plan.slug}`);

  await page.goto(`${BASE}/p/${plan.slug}`);
  const toggle = page.getByLabel("Let my AI agent make changes");
  await expect(toggle).not.toBeChecked();
  await toggle.check();
  await expect(page.getByText("It can change your answers")).toBeVisible();
  if (OUT) await page.getByRole("region", { name: "Your AI agent" }).screenshot({ path: `${OUT}/agent-event.png` });
  expect((await change()).isError).toBeFalsy();

  await page.goto(`${BASE}/account`);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(card.getByLabel("Beach day")).toBeChecked();
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze()).violations.map((v) => `${v.id}: ${v.nodes[0].target}`)).toEqual([]);
  if (OUT) await card.screenshot({ path: `${OUT}/agent-account.png` });
  await card.getByLabel("Beach day").uncheck();
  await expect(card.getByLabel("Beach day")).toBeEnabled();
  await expect.poll(async () => (await change()).isError).toBe(true);
  await card.getByRole("button", { name: "Turn off" }).click();
  await expect(card.getByText("Off", { exact: true })).toBeVisible();
  expect((await page.request.get(link)).status()).toBe(404);
});
