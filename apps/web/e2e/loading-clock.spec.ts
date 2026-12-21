import { test, expect } from "@playwright/test";
import { BASE } from "../../../playwright.config";

test("The app clock runs only while the page is loading and respects reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/v1/account", async route => {
    await pending;
    await route.continue();
  });
  await page.goto(BASE + "/account");
  const minute = page.locator(".appbar .minuteHand");
  const hour = page.locator(".appbar .hourHand");
  await expect(page.getByRole("status")).toHaveText("Loading…");
  await expect(minute).toHaveCSS("animation-iteration-count", "infinite");
  await expect(hour).toHaveCSS("animation-duration", "9s");
  await expect(page.locator(".appbar .logo svg")).toHaveCSS("animation-name", "none");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(minute).toHaveCSS("animation-name", "none");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(minute).toHaveCSS("animation-name", "clockTurn");
  release();
  await expect(page.locator(".authLayout")).toBeVisible();
  await expect(minute).toHaveCSS("animation-name", "none");
  await expect(hour).toHaveCSS("animation-name", "none");
  await page.goto(BASE);
  await expect(page.locator(".siteHeader .minuteHand")).toHaveCSS("animation-duration", "1.5s");
  await expect(page.locator(".appbar")).toHaveCount(0);
});
