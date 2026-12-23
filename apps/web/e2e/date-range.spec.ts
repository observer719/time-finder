import { test, expect } from "@playwright/test";
import { BASE } from "../../../playwright.config";
import { makePlan } from "./helpers";

const SHOTS = "demo";

for (const width of [390, 1280]) test(`the organiser changes the date range (${width})`, async ({ browser }) => {
  const { slug, secret, api } = await makePlan({ start: "2027-03-10", end: "2027-03-14" });
  const H = { Origin: new URL(BASE).origin }, at = `api/v1/plans/${slug}`;
  const guest = await browser.newContext();
  const j = (await (await guest.request.post(`${BASE}/${at}/participants`, { data: { name: "Sam" }, headers: H })).json()).data;
  await guest.request.put(`${BASE}/${at}/participants/${j.participant.id}/responses`, { data: [{ date: "2027-03-10", state: "free" }, { date: "2027-03-14", state: "free" }], headers: H });
  await guest.close();

  const page = await (await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: 2 })).newPage();
  await page.goto(`${BASE}/a/${slug}#${secret}`);
  const form = page.locator("#date-range");
  await form.scrollIntoViewIfNeeded();
  await expect(form.getByLabel("First day")).toHaveValue("2027-03-10");
  await expect(form.getByLabel("Last day")).toHaveValue("2027-03-14");

  // Extending needs no question.
  await form.getByLabel("Last day").fill("2027-03-17");
  await form.getByRole("button", { name: "Change dates" }).click();
  await expect(page.getByText("Dates updated")).toBeVisible();
  expect((await (await api.get(at)).json()).data.plan.dates.at(-1)).toBe("2027-03-17");

  // Shrinking over an answer asks first.
  await form.getByLabel("Last day").fill("2027-03-12");
  await form.getByRole("button", { name: "Change dates" }).click();
  await expect(form.getByRole("alert")).toContainText("1 answer is on days that will be removed, from 1 person");
  await form.screenshot({ path: `${SHOTS}/date-range-${width}-confirm.png` });
  expect((await (await api.get(at)).json()).data.plan.dates.at(-1)).toBe("2027-03-17");
  await form.getByRole("button", { name: "Cancel" }).click();
  await expect(form.getByRole("alert")).toHaveCount(0);
  await form.getByRole("button", { name: "Change dates" }).click();
  await form.getByRole("button", { name: "Remove those days" }).click();
  await expect(page.getByText("Dates updated")).toBeVisible();
  const d = (await (await api.get(at)).json()).data;
  expect(d.plan.dates).toEqual(["2027-03-10", "2027-03-11", "2027-03-12"]);
  expect(d.responses.map((r: any) => r.date)).toEqual(["2027-03-10"]);
  await form.screenshot({ path: `${SHOTS}/date-range-${width}.png` });
});
