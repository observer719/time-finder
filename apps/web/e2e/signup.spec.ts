import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { makePlan, readable } from "./helpers";
import { BASE } from "../../../playwright.config";

const OUT = process.env.OUT;
async function phone(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", { options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
}

test("A41: sign up with a name and avatar, make an event, tap days, and they're saved", async ({ page }) => {
  test.setTimeout(60_000);
  await phone(page);
  await page.goto(`${BASE}/account`);
  const create = page.getByRole("button", { name: "Create free account" });
  await expect(create).toBeDisabled();
  await page.getByLabel("Display name").fill("Morgan");
  if (OUT) await page.screenshot({ path: `${OUT}/signup-name.png` });
  await create.click();
  await expect(page.getByRole("heading", { name: "Customise your avatar?" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Skip" })).toBeVisible();
  await page.getByRole("button", { name: "Emoji 🍕" }).click();
  expect((await new AxeBuilder({ page }).include(".authPanel").withTags(["wcag2a", "wcag2aa"]).analyze()).violations.map((v) => `${v.id}: ${v.nodes[0].target}`)).toEqual([]);
  if (OUT) await page.screenshot({ path: `${OUT}/signup-avatar.png`, fullPage: true });
  await page.getByRole("button", { name: "Save my sticker" }).click();

  await page.getByText("+ New plan").click();
  await page.getByLabel("Title").fill("Beach day");
  await page.getByLabel("From").fill("2027-05-10");
  await page.getByLabel("To", { exact: true }).fill("2027-05-14");
  await page.getByRole("button", { name: "Make the plan" }).click();
  await page.goto((await page.getByRole("link", { name: "Open event" }).getAttribute("href"))!);
  if (OUT) await page.screenshot({ path: `${OUT}/signup-organiser.png` });
  // Joining with two selected dates saves both replies.
  await page.getByLabel("Multi-select").check();
  const day = (d: string) => page.locator("#dates").getByRole("button", { name: new RegExp(d) }).first();
  await day("11 May").click();
  await day("12 May").click();
  await page.getByRole("button",{name:"Set availability (2)"}).click();
  await page.getByRole("group",{name:"Your answer"}).getByRole("button",{name:"Free",exact:true}).click();
  await expect(page.getByText("2 of 5 answered")).toBeVisible();
  await expect(page.locator("#join")).toHaveCount(0);
  const slug = page.url().split("/").pop();
  await expect.poll(async () => (await (await page.request.get(`${BASE}/api/v1/plans/${slug}`)).json()).data.responses.map((r: { date: string }) => r.date)).toEqual(["2027-05-11", "2027-05-12"]);
  await page.reload();
  await expect(page.getByText("2 of 5 answered")).toBeVisible();
  await expect(page.getByRole("region", { name: "Your response" }).getByRole("link", { name: "Saved to your account" })).toBeVisible();
  if (OUT) await page.screenshot({ path: `${OUT}/signup-picked.png` });
});

test("A41: an older account is asked its name once, and a guest is told to add theirs", async ({ page }) => {
  await phone(page);
  await page.goto(`${BASE}/account`);
  await page.getByLabel("Display name").fill("Time Finder 1a2b3c4d");
  await page.getByRole("button", { name: "Create free account" }).click();
  await page.getByRole("button", { name: "Skip" }).click();
  const ask = page.getByRole("region", { name: "What should we call you?" });
  await expect(ask).toBeVisible();
  await readable(page, "section.hl");
  if (OUT) await page.screenshot({ path: `${OUT}/namecard-name.png` });
  await ask.getByLabel("Display name").fill("Robin");
  await ask.getByRole("button", { name: "Save name" }).click();
  await expect(ask.getByRole("heading", { name: "Customise your avatar?" })).toBeVisible();
  await readable(page, "section.hl");
  if (OUT) await page.screenshot({ path: `${OUT}/namecard-avatar.png`, fullPage: true });
  await expect(page.getByRole("heading", { name: "What should we call you?" })).toHaveCount(0);
  await ask.getByRole("button", { name: "Skip" }).click();
  await expect(ask).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Event history" })).toBeVisible();
  await expect(ask).toHaveCount(0);
  for (const name of ["Settings", "Manage account"]) {
    await page.getByRole("navigation", { name: "Account" }).getByRole("link", { name }).click();
    await readable(page, ".accountHub .card");
  }

  await page.context().clearCookies();
  const plan = await makePlan({ start: "2027-05-10", end: "2027-05-14" });
  await page.goto(`${BASE}/p/${plan.slug}`);
  await page.locator("#dates").getByRole("button", { name: /11 May/ }).first().click();
  await page.getByRole("button",{name:"Add your name to respond"}).click();
  await expect(page.locator("#join input")).toBeFocused();
});

test("A41: an older account with no name can still answer its own event", async ({ page }) => {
  await phone(page);
  await page.goto(`${BASE}/account`);
  await page.getByLabel("Display name").fill("Time Finder 1a2b3c4d");
  await page.getByRole("button", { name: "Create free account" }).click();
  await page.getByRole("button", { name: "Skip" }).click();
  // Ignores the question about their name and goes straight to an event.
  const r = await page.request.post(`${BASE}/api/v1/plans`, { data: { title: "Beach day", start: "2027-05-10", end: "2027-05-14" }, headers: { Origin: new URL(BASE).origin } });
  const { slug } = (await r.json()).data;
  await page.goto(`${BASE}/p/${slug}`);
  const day = page.locator("#dates").getByRole("button", { name: /11 May/ }).first();
  await day.click();
  await page.getByRole("button",{name:"Add your name to respond"}).click();
  await page.locator("#join input").fill("Morgan");
  await page.getByRole("button", { name: "I'm keen!" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();
  await day.click();
  await page.getByRole("group",{name:"Your answer"}).getByRole("button",{name:"Free",exact:true}).click();
  await expect.poll(async () => (await (await page.request.get(`${BASE}/api/v1/plans/${slug}`)).json()).data.responses.length).toBe(1);
  expect((await (await page.request.get(`${BASE}/api/v1/account`)).json()).data.account).toMatchObject({ display_name: "Morgan", needs_name: false });
});
