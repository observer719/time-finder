import { test, expect } from "@playwright/test";
import { makePlan } from "./helpers";
import { BASE } from "../../../playwright.config";

const OUT = process.env.OUT;

for (const width of [390, 1280]) test(`A45: the organiser gets two tabs and picks days in the summary (${width})`, async ({ page, browser }) => {
  await page.setViewportSize({ width, height: 844 });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", { options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  await page.goto(`${BASE}/account`);
  await page.getByLabel("Display name").fill("Morgan");
  await page.getByRole("button", { name: "Create free account" }).click();
  await page.getByRole("button", { name: "Skip" }).click();
  const made = await page.request.post(`${BASE}/api/v1/plans`, { data: { title: "Beach day", start: "2027-05-10", end: "2027-05-14" }, headers: { Origin: new URL(BASE).origin } });
  const { slug } = (await made.json()).data;
  const saved = async () => (await (await page.request.get(`${BASE}/api/v1/plans/${slug}`)).json()).data;

  const shot = async (name: string) => {
    if (!OUT) return;
    await page.evaluate(async () => { scrollTo(0, 0); await Promise.all([...document.querySelectorAll(".modebar a")].flatMap((e) => e.getAnimations()).map((x) => x.finished)); });
    await page.screenshot({ path: `${OUT}/tabs-${name}-${width}.png` });
  };
  await page.goto(`${BASE}/p/${slug}`);
  const tabs = page.getByRole("navigation", { name: "Event pages" });
  const summary = tabs.getByRole("link", { name: "Event summary" }), edit = tabs.getByRole("link", { name: "Edit view" });
  await expect(summary).toHaveAttribute("aria-current", "page");
  await page.locator("#dates").getByRole("button", { name: /11 May/ }).first().click();
  await expect.poll(async () => (await saved()).responses.map((r: { date: string }) => r.date)).toEqual(["2027-05-11"]);
  expect((await saved()).plan.chosen_date).toBeNull(); // picking my day never sets the final day
  await shot("summary");

  await edit.click();
  await expect(page).toHaveURL(/\?tab=edit$/);
  await expect(page.locator("#settings")).toBeVisible();
  await shot("edit");
  await page.reload();
  await expect(edit).toHaveAttribute("aria-current", "page");
  await page.getByRole("button", { name: "Finalise this day" }).first().click();
  await expect(page.getByText(/Final day: /)).toBeVisible();
  await page.goBack();
  await expect(summary).toHaveAttribute("aria-current", "page");
  await expect(page.locator("#settings")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

  const guest = await (await browser.newContext()).newPage();
  await guest.goto(`${BASE}/p/${slug}?tab=edit`);
  await expect(guest.locator("#dates")).toBeVisible();
  await expect(guest.getByRole("navigation", { name: "Event pages" })).toHaveCount(0);
  await expect(guest.locator("#settings")).toHaveCount(0);
});

test("A45: Pick my days on the edit view goes to the calendar", async ({ page }) => {
  const plan = await makePlan({ start: "2027-05-10", end: "2027-05-14" });
  await page.goto(`${BASE}/p/${plan.slug}?tab=edit#${plan.secret}`);
  await page.getByRole("button", { name: "Pick my days" }).click();
  await expect(page.locator("#dates")).toBeFocused();
  await expect(page).not.toHaveURL(/tab=edit/);
});
