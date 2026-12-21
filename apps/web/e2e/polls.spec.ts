import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { joinAs, makePlan } from "./helpers";
import { BASE } from "../../../playwright.config";

const OUT = process.env.OUT;
const axe = async (page: Page) => {
  // Colours fade for a moment after a change, and mid-fade ones don't count.
  await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a instanceof CSSTransition).map((a) => a.finished.catch(() => {}))));
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze()).violations.map((v) => `${v.id}: ${v.nodes[0].target}`)).toEqual([]);
};

test("A40: make polls, vote on a phone, rank with buttons, then close", async ({ browser }) => {
  test.setTimeout(90_000);
  const plan = await makePlan({ end: "2027-01-10" }), scale = OUT ? 2 : 1;
  const guest = await (await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: scale })).newPage();
  await joinAs(guest, plan.slug, "Alex");
  const card = (p: Page) => p.getByRole("region", { name: "Polls" });
  await expect(card(guest)).toHaveCount(0);

  const org = await (await browser.newContext({ viewport: { width: 1300, height: 900 }, deviceScaleFactor: scale })).newPage();
  org.on("dialog", (d) => d.accept());
  expect((await org.request.post(`${BASE}/api/v1/admin/session`, { data: { token: "e2e-token" } })).ok()).toBe(true);
  await org.goto(`${BASE}/p/${plan.slug}?tab=edit`);
  for (const [question, kind, options] of [["Where should we eat?", "Pick one", ["Fish and chips", "Thai"]], ["What should we bring to play?", "Pick any", ["Footy", "Frisbee", "Cards"]], ["Best beach?", "Put in order", ["Bondi", "Coogee", "Manly"]]] as const) {
    await card(org).getByRole("button", { name: "Add poll" }).click();
    const form = card(org).getByRole("form", { name: "New poll" });
    await form.getByLabel("Question").fill(question);
    await form.getByLabel("How people vote").selectOption({ label: kind });
    if (options.length > 2) await form.getByRole("button", { name: "Add option" }).click();
    for (const [i, o] of options.entries()) await form.getByLabel(`Option ${i + 1}`, { exact: true }).fill(o);
    if (OUT && kind === "Put in order") await card(org).screenshot({ path: `${OUT}/polls-new.png` });
    await form.getByRole("button", { name: "Add poll" }).click();
    await expect(card(org).getByRole("group", { name: question })).toBeVisible();
  }
  await axe(org);

  await guest.reload();
  const poll = (p: Page, name: string) => card(p).getByRole("group", { name });
  await poll(guest, "Where should we eat?").getByLabel("Thai").check();
  await expect(poll(guest, "Where should we eat?").getByText("1 person has voted")).toBeVisible();
  for (const x of ["Footy", "Cards"]) await poll(guest, "What should we bring").getByLabel(x).check();
  // Two quick ticks are both kept.
  await expect.poll(async () => (await (await guest.request.get(`${BASE}/api/v1/plans/${plan.slug}`)).json()).data.polls[1].votes[0]?.choice.length).toBe(2)
  const rank = poll(guest, "Best beach?");
  await rank.getByRole("button", { name: "Move Manly up" }).click();
  await rank.getByRole("button", { name: "Move Manly up" }).click();
  await expect(rank.getByRole("button", { name: "Move Manly up" })).toBeDisabled();
  await rank.getByRole("button", { name: "Save my order" }).click();
  await expect(rank.getByText(/average 1$/)).toBeVisible();
  expect(await guest.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await axe(guest);
  if (OUT) await card(guest).screenshot({ path: `${OUT}/polls-phone.png` });

  await org.reload();
  await expect(poll(org, "Where should we eat?").getByText("Alex")).toBeVisible();
  if (OUT) await card(org).screenshot({ path: `${OUT}/polls-organiser.png` });
  const eat = poll(org, "Where should we eat?");
  await eat.getByRole("button", { name: "Edit" }).click();
  await card(org).getByLabel("Option 2", { exact: true }).fill("Thai place");
  await card(org).getByRole("button", { name: "Save poll" }).click();
  await expect(eat.getByText("Thai place")).toBeVisible();
  await eat.getByRole("button", { name: "Close poll" }).click();
  await expect(eat.getByRole("button", { name: "Open again" })).toBeVisible();
  await poll(org, "Best beach?").getByRole("button", { name: "Delete" }).click();
  await expect(poll(org, "Best beach?")).toHaveCount(0);
  await guest.reload();
  await expect(poll(guest, "Where should we eat?").getByText("closed")).toBeVisible();
  await expect(poll(guest, "Where should we eat?").getByRole("radio")).toHaveCount(0);
});
