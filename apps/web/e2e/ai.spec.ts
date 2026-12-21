import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "@playwright/test";
import { makePlan } from "./helpers";
import { BASE } from "../../../playwright.config";

test("A26: organiser turns on AI access, gets instructions to copy, and turns it off", async ({ browser, request }) => {
  const { slug, secret } = await makePlan();
  for (const width of [1440, 390]) {
    const page = await (await browser.newContext({ viewport: { width, height: 900 } })).newPage();
    await page.goto(`${BASE}/a/${slug}#${secret}`);
    const card = page.getByRole("region", { name: "AI access" });
    await expect(card).toContainText("Off");
    await card.getByRole("button", { name: "Turn on and make a link" }).click();
    const sheet = page.getByRole("dialog", { name: "Give this to your assistant" });
    await expect(sheet.getByRole("button", { name: "Copy instructions" })).toBeVisible();
    await expect(sheet.locator(".ai-text")).toContainText("claude mcp add --transport http");
    const link = (await sheet.locator(".linkbox code").textContent())!;
    expect((await request.get(link)).status()).toBe(200);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
    expect((await new AxeBuilder({ page }).include("[role=dialog]").withTags(["wcag2a", "wcag2aa"]).analyze()).violations.map((v) => v.id + " " + v.nodes[0].target + " " + v.nodes[0].failureSummary)).toEqual([]);
    await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));
    if (process.env.OUT) {
      // The link in this picture belongs to a throwaway test server.
      await page.screenshot({ path: `${process.env.OUT}/ai-sheet-${width}.png` });
    }
    await page.keyboard.press("Escape");
    await expect(card).toContainText("On · read only");
    if (process.env.OUT) await card.screenshot({ path: `${process.env.OUT}/ai-card-${width}.png` });
    await card.getByRole("button", { name: "Turn off" }).click();
    await expect(card).toContainText("Off");
    expect((await request.get(link)).status()).toBe(404);
  }
});
