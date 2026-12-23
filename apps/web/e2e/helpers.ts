import AxeBuilder from "@axe-core/playwright";
import { request, type Page, expect } from "@playwright/test";
import { BASE } from "../../../playwright.config";

export async function makePlan(extra: Record<string, unknown> = {}) {
  const ctx = await request.newContext({ baseURL: `${BASE}/` });
  await ctx.post("api/v1/admin/session", { data: { token: "e2e-token" } });
  const r = await ctx.post("api/v1/plans", { data: { title: "Beach day", start: "2027-01-01", end: "2027-01-31", location_name: "Cronulla Beach", location_address: "Cronulla NSW", ...extra } });
  const data = (await r.json()).data;
  return { slug: data.slug as string, secret: data.admin_secret as string, api: ctx };
}

export async function joinAs(page: Page, slug: string, name: string) {
  await page.goto(`${BASE}/p/${slug}`);
  await page.getByLabel(/Your name|Or type your name/).fill(name);
  await page.getByRole("button", { name: "I'm keen!" }).click();
  await expect(page.getByRole("dialog", { name: "Sweet, you're in!" })).toBeVisible();
  await page.getByRole("button", { name: "Got it" }).click();
  await expect(page.getByText(`You are ${name}`)).toBeVisible();
}

export const day = (page: Page, date: string) => page.locator(`button.cell[data-date="${date}"]`);

export async function waitSaved(page: Page) {
  await expect(page.getByText("Sweet, saved!")).toBeVisible();
}

/** Text inside these cards has enough contrast (and it can be worked out, so not over a pattern), in light and dark, on a computer and a phone. */
export async function readable(page: Page, card: string) {
  const size = page.viewportSize();
  for (const viewport of [{ width: 1280, height: 850 }, { width: 390, height: 844 }]) for (const colorScheme of ["light", "dark"] as const) {
    await page.setViewportSize(viewport); await page.emulateMedia({ colorScheme }); await page.waitForTimeout(350); // colours fade between themes
    const r = await new AxeBuilder({ page }).include(card).withRules(["color-contrast"]).analyze();
    expect([...r.violations, ...r.incomplete].flatMap((v) => v.nodes.map((n) => `${viewport.width} ${colorScheme} ${n.target} ${n.any[0]?.message ?? ""}`))).toEqual([]);
  }
  await page.emulateMedia({ colorScheme: "light" }); if (size) await page.setViewportSize(size);
  await page.waitForTimeout(350);
}

export async function answerDay(page: Page, date: string, answer = "Free") {
  // A puck has its own guest details button. Tap the date itself.
  await day(page, date).click({position:{x:10,y:12}});
  await page.getByRole("group",{name:"Your answer"}).getByRole("button",{name:answer,exact:true}).click();
}
