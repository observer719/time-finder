import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { BASE } from "../../../playwright.config";
import { answerDay, joinAs, makePlan, waitSaved } from "./helpers";

test("CL-12: friend page screenshot and axe accessibility check", async ({ page }, info) => {
  const { slug } = await makePlan({ most_wanted: ["BBQ"] });
  await joinAs(page, slug, "Alex Brown");
  await answerDay(page, "2027-01-16");
  await answerDay(page, "2027-01-17", "Maybe");
  await waitSaved(page);
  await page.getByRole("button", { name: "Skip" }).click();
  await page.screenshot({ path: `apps/web/e2e/screenshots/friend-${info.project.name}.png`, fullPage: true });
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.length} (${v.nodes[0]?.target})`)).toEqual([]);
});

test("CL-12: organiser page screenshot and axe check", async ({ page }, info) => {
  const { slug, secret } = await makePlan();
  await page.goto(`${BASE}/a/${slug}#${secret}`);
  await expect(page.getByRole("heading", { name: "Best days" })).toBeVisible();
  await page.screenshot({ path: `apps/web/e2e/screenshots/organiser-${info.project.name}.png`, fullPage: true });
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.length} (${v.nodes[0]?.target})`)).toEqual([]);
});
