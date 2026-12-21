import { test, expect } from "@playwright/test";
import { BASE } from "../../../playwright.config";

const OUT = process.env.OUT;

for (const width of [390, 1280]) test(`A48: a weekend trip, from making it to the final dates (${width})`, async ({ page, browser }) => {
  await page.setViewportSize({ width, height: 900 });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", { options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  await page.goto(`${BASE}/account`);
  await page.getByLabel("Display name").fill("Morgan");
  await page.getByRole("button", { name: "Create free account" }).click();
  await page.getByRole("button", { name: "Skip" }).click();

  await page.getByText("+ New plan").click();
  await page.getByLabel("Title").fill("Weekend away");
  await page.getByLabel("From").fill("2027-05-10");
  await page.getByLabel("To", { exact: true }).fill("2027-05-12");
  await page.getByLabel("How long is it?").selectOption("3 days");
  await page.getByLabel("Starts on").selectOption("Friday");
  await expect(page.getByText("There aren't 3 days in a row starting on that day")).toBeVisible();
  await expect(page.getByRole("button", { name: "Make the plan" })).toBeDisabled();
  await page.getByLabel("To", { exact: true }).fill("2027-05-30");
  if (OUT) await page.locator("form", { has: page.getByLabel("How long is it?") }).screenshot({ path: `${OUT}/trip-create-${width}.png` });
  await page.getByRole("button", { name: "Make the plan" }).click();
  const slug = (await page.locator(".created code").innerText()).slice(-16);

  const H = { Origin: new URL(BASE).origin }, at = `${BASE}/api/v1/plans/${slug}`;
  const answer = async (name: string, free: string[], maybe: string[] = []) => {
    const c = await browser.newContext();
    const j = (await (await c.request.post(`${at}/participants`, { data: { name }, headers: H })).json()).data;
    const r = await c.request.put(`${at}/participants/${j.participant.id}/responses`, { data: [...free.map((date) => ({ date, state: "free" })), ...maybe.map((date) => ({ date, state: "maybe" }))], headers: H });
    expect(r.status()).toBe(200);
    await c.close();
  };
  await answer("Sam", ["2027-05-21", "2027-05-22", "2027-05-23"]);
  await answer("Alex", ["2027-05-21", "2027-05-22", "2027-05-23", "2027-05-14"]);
  await answer("Jess", ["2027-05-14", "2027-05-15", "2027-05-21"], ["2027-05-16"]);

  await page.goto(`${BASE}/p/${slug}`);
  const most = page.getByRole("group", { name: "Best dates" }).getByRole("button");
  await expect(most.first()).toContainText("Fri 21 to Sun 23 May");
  await expect(most.first()).toContainText("2 free");
  await expect(most).toHaveCount(3); // Fridays only
  await expect(page.locator("button.cell.best")).toHaveCount(3);
  await expect(page.getByText("It goes for 3 days")).toBeVisible();
  if (OUT) await page.screenshot({ path: `${OUT}/trip-summary-${width}.png`, fullPage: true });

  await page.goto(`${BASE}/p/${slug}?tab=edit`);
  await page.getByRole("button", { name: "Finalise these dates" }).first().click();
  await expect(page.getByText("Final dates: Fri 21 to Sun 23 May 2027")).toBeVisible();
  if (OUT) await page.screenshot({ path: `${OUT}/trip-final-${width}.png` });
  const guest = await (await browser.newContext({ viewport: { width, height: 900 } })).newPage();
  await guest.goto(`${BASE}/p/${slug}`);
  await expect(guest.getByText("It's Fri 21 to Sun 23 May 2027")).toBeVisible();
  await expect(guest.locator("button.cell.chosen")).toHaveCount(3);
  expect(await guest.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

  await page.getByRole("button", { name: "Unfinalise" }).click();
  await expect(page.getByText("Final dates:")).toHaveCount(0);
  await page.getByLabel("How long is it?").selectOption("1 day");
  await expect(page.getByRole("button", { name: "Finalise this day" }).first()).toBeVisible();
});
