import { test, expect } from "@playwright/test";
import { BASE } from "../../../playwright.config";
import { makePlan } from "./helpers";

test("Guests can move around an event, choose their theme and return from account sign-in", async ({ page }) => {
  const { slug } = await makePlan();
  const url = BASE + "/p/" + slug;
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto(url);
  const nav = page.getByRole("navigation", { name: "Event sections" });
  for (const [label, id] of [["Carpool", "ride"], ["Bring list", "list"], ["Dates", "dates"]]) {
    await nav.getByRole("button", { name: label }).click();
    await expect(page.locator("#" + id)).toBeFocused();
    await expect(page).toHaveURL(url);
  }
  await page.getByRole("button", { name: "Dark mode" }).click();
  await page.getByRole("link", { name: "My account" }).click();
  await expect(page.getByRole("heading", { name: "Your Time Finder" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.locator("main input")).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Create free account" })).toBeVisible();
  for (const width of [320, 390, 820, 1280]) {
    await page.setViewportSize({ width, height: 890 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    if (process.env.OUT) await page.screenshot({ path: process.env.OUT + "/account-" + width + ".png", fullPage: true });
  }
  await page.getByRole("link", { name: "Back to event" }).click();
  await expect(page).toHaveURL(url);
  await expect(page.getByLabel("Your name")).toBeVisible();
  await page.getByRole("button", { name: "Dark mode" }).click();
  if (process.env.OUT) await page.screenshot({ path: process.env.OUT + "/guest.png", fullPage: true });
});
