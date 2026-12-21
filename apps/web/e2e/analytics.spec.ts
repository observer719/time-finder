import AxeBuilder from "@axe-core/playwright";
import { test, expect, request as api } from "@playwright/test";
import { makePlan } from "./helpers";
import { BASE } from "../../../playwright.config";

test("A30: the site organiser sees who's using it, where, and when to scale", async ({ browser }) => {
  const { slug } = await makePlan();
  const net = await api.newContext();
  const visit = (country: string, region: string, n: number) => Promise.all(Array.from({ length: n }, () => net.get(`${BASE}/p/${slug}`, { headers: { "sec-fetch-dest": "document", "cf-ipcountry": country, "cf-region": region } })));
  for (const [c, r, n] of [["AU", "New South Wales", 64], ["AU", "Victoria", 21], ["AU", "Queensland", 9], ["AU", "Tasmania", 2], ["NZ", "Auckland", 17], ["GB", "England", 8], ["US", "California", 5], ["SG", "", 3]] as const) await visit(c, r, n);

  for (const name of ["Alex", "Bea", "Cam"]) expect((await net.post(`${BASE}/api/v1/plans/${slug}/participants`, { data: { name } })).status()).toBe(201);

  for (const width of [1280, 390]) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: 2 }), page = await ctx.newPage();
    const errors: string[] = [], outside: string[] = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    page.on("request", (r) => { if (!r.url().startsWith(new URL(BASE).origin) && !/^(blob|data):/.test(r.url())) outside.push(r.url()); });
    if (width === 1280) {
      await page.goto(`${BASE}/admin/analytics`);
      await expect(page.getByText("Only the site organiser can see this")).toBeVisible();
    }
    expect((await page.request.post(`${BASE}/api/v1/admin/session`, { data: { token: "e2e-token" } })).ok()).toBe(true);
    await page.goto(`${BASE}/admin`);
    await page.getByRole("link", { name: "Analytics" }).click();
    await expect(page.getByRole("heading", { name: "Analytics", level: 1 })).toBeVisible();
    const countries = page.getByRole("table").filter({ hasText: "New Zealand" });
    await expect(countries.getByRole("row", { name: /Australia 96/ })).toBeVisible();
    await expect(page.getByRole("row", { name: /^New South Wales 64/ })).toBeVisible();
    await expect(page.getByText("Tasmania")).toHaveCount(0);
    await page.getByRole("button", { name: /^Australia: 96 visits/ }).click();
    await expect(countries.locator("tr.on")).toContainText("Australia");
    await page.getByRole("button", { name: /^Australia: 96 visits/ }).click();
    const plot = page.getByRole("group", { name: /Plan page visits each day/ });
    await plot.focus();
    await page.keyboard.press("ArrowLeft");
    await expect(page.getByText(/^\d+ visits on /)).toBeVisible();
    await page.getByRole("button", { name: "Last 7 days" }).click();
    await expect(page.getByText(/visits in 7 days/)).toBeVisible();
    await expect(page.getByRole("region", { name: "Server limits" }).getByRole("row")).toHaveCount(6);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
    // Colours fade when the range changes, and contrast is only fair once they settle.
    await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a instanceof CSSTransition).map((a) => a.finished.catch(() => {}))));
    expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze()).violations.map((v) => `${v.id}: ${v.nodes[0].target}`)).toEqual([]);
    await page.waitForLoadState("networkidle");
    if (process.env.OUT) { await page.evaluate(() => (document.activeElement as HTMLElement)?.blur()); await page.screenshot({ path: `${process.env.OUT}/analytics-sample-${width}.png`, fullPage: true }); }
    expect([errors, outside]).toEqual([[], []]);
    await ctx.close();
  }
});
