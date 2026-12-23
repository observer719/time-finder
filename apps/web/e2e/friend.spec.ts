import { test, expect } from "@playwright/test";
import { BASE } from "../../../playwright.config";
import { answerDay, day, joinAs, makePlan, waitSaved } from "./helpers";

test("CL-07: join, customise sticker, mark 5 days, reload, stickers persist", async ({ page }) => {
  const { slug } = await makePlan();
  await joinAs(page, slug, "Alex Brown");
  await page.getByRole("button", { name: "Customise" }).click();
  await page.getByRole("button", { name: "Emoji 🦙" }).click();
  await page.getByRole("button", { name: "Save my sticker" }).click();
  await expect(page.getByText("Looking good")).toBeVisible();

  for (const d of ["2027-01-09", "2027-01-10", "2027-01-16"]) await answerDay(page, d);
  await answerDay(page, "2027-01-17", "Maybe");
  await answerDay(page, "2027-01-23", "Busy");
  await waitSaved(page);
  await page.reload();
  await expect(day(page, "2027-01-16")).toHaveAttribute("aria-label", /you're free/);
  await expect(day(page, "2027-01-17")).toHaveAttribute("aria-label", /you're maybe/);
  await expect(day(page, "2027-01-23")).toHaveAttribute("aria-label", /you're busy/);
  await expect(day(page, "2027-01-16").locator('..').locator('.dayGuest .sticker[aria-label="Alex Brown, free"]')).toBeVisible();
  await answerDay(page, "2027-01-23", "Clear");
  await waitSaved(page);
  await page.reload();
  await expect(day(page, "2027-01-23")).toHaveAttribute("aria-label", /you haven't said/);
});

test("CL-08: add a note to a day, see the folded corner, open it", async ({ page }) => {
  const { slug } = await makePlan();
  await joinAs(page, slug, "Sam");
  await page.getByRole("button", { name: /Details for Sat 16 Jan/ }).click();
  await page.getByLabel(/A sticky note on Sat 16 Jan/).fill("Can do after 3");
  await page.getByRole("button", { name: "Stick it up" }).click();
  await page.getByRole("button", { name: "Close" }).click();
  const fold = page.getByRole("button", { name: "Notes on Sat 16 Jan" });
  await expect(fold).toBeVisible();
  await fold.click();
  await expect(page.getByRole("dialog").getByText("Can do after 3")).toBeVisible();
});

test("CL-09: pledge and see your sticker on the item", async ({ page }) => {
  const { slug } = await makePlan({ most_wanted: ["BBQ"] });
  await joinAs(page, slug, "Priya Rao");
  const row = page.locator("li", { hasText: "BBQ" });
  await expect(row.getByText("Still needed")).toBeVisible();
  await row.getByRole("button", { name: "I'll bring it" }).click();
  await expect(row.getByText("Covered ✓")).toBeVisible();
  await expect(row.getByRole("img", { name: "Priya Rao" })).toBeVisible();
  await page.getByRole("button", { name: "Add something" }).click();
  await page.getByLabel("What is it?").fill("Folding chairs");
  await page.getByLabel(/How many needed/).fill("6");
  await page.getByRole("button", { name: "Add it" }).click();
  await expect(page.locator("li", { hasText: "Folding chairs" })).toContainText("0 of 6");
});

test("CL-10: driver offers 2 seats, two friends hop in, third sees full", async ({ browser }) => {
  const { slug } = await makePlan();
  const ctx = () => browser.newContext({ viewport: { width: 375, height: 812 } });
  const driverCtx = await ctx();
  const driver = await driverCtx.newPage();
  await joinAs(driver, slug, "Sam Moss");
  await answerDay(driver, "2027-01-16");
  await waitSaved(driver);
  await expect(driver.getByRole("heading", { name: "How are you getting there?" })).toBeVisible();
  await driver.getByRole("button", { name: "One fewer seat" }).click();
  await driver.getByRole("button", { name: "I can drive, I have" }).click();
  await driver.getByRole("textbox", { name: "Postcode", exact: true }).fill("2560");
  await driver.getByRole("button", { name: "I can drive, I have" }).click();
  await expect(driver.getByText("Sam Moss drives from 2560")).toBeVisible();
  await expect(driver.getByText("2 seats left")).toBeVisible();

  for (const name of ["Rider One", "Rider Two"]) {
    const c = await ctx();
    const p = await c.newPage();
    await joinAs(p, slug, name);
    await p.getByRole("button", { name: "Hop in" }).click();
    await expect(p.getByRole("button", { name: /You're in/ })).toBeVisible();
    await c.close();
  }
  const third = await (await ctx()).newPage();
  await joinAs(third, slug, "Rider Three");
  await expect(third.locator(".driver", { hasText: "Sam Moss" }).getByText("Full").first()).toBeVisible();
  await expect(third.getByRole("button", { name: "Hop in" })).toHaveCount(0);
  // Map shows one bubble for 2560.
  await expect(third.getByRole("button", { name: /^2560 .*: 1 person/ })).toBeVisible();
});

test("CL-11: three friends answer, organiser picks the top day, friends see the banner", async ({ browser }) => {
  const { slug, secret } = await makePlan();
  const answers: Record<string, string[]> = { Alex: ["2027-01-16", "2027-01-23"], Bea: ["2027-01-16"], Cam: ["2027-01-16", "2027-01-17"] };
  for (const [name, days] of Object.entries(answers)) {
    const c = await browser.newContext({ viewport: { width: 375, height: 812 } });
    const p = await c.newPage();
    await joinAs(p, slug, name);
    for (const d of days) await answerDay(p, d);
    await waitSaved(p);
    await c.close();
  }
  const orgCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const org = await orgCtx.newPage();
  await org.goto(`${BASE}/a/${slug}#${secret}`);
  const top = org.locator(".bestcards .card").first();
  await expect(top).toContainText("Sat 16 Jan");
  await expect(top).toContainText("3 free");
  await top.getByRole("button", { name: "Finalise this day" }).click();
  await expect(org.getByText("Final day: Sat 16 Jan 2027")).toBeVisible();
  await org.getByRole("button", { name: "Unfinalise" }).click();
  await expect(org.getByText("Final day: ")).toHaveCount(0);
  await top.getByRole("button", { name: "Finalise this day" }).click();
  await expect(org.getByText("Final day: Sat 16 Jan 2027")).toBeVisible();
  const friend = await (await browser.newContext()).newPage();
  await friend.goto(`${BASE}/p/${slug}`);
  await expect(friend.getByText("It's Sat 16 Jan 2027")).toBeVisible();
  await friend.getByRole("button", { name: "Subscribe", exact:true }).click();
  await expect(friend.getByRole("link", { name: "Download a one-time .ics file" })).toBeVisible();
});

test("Is this you? prompt on a taken name", async ({ page }) => {
  const { slug } = await makePlan();
  await joinAs(page, slug, "Jo");
  const other = await page.context().browser()!.newContext();
  const p2 = await other.newPage();
  await p2.goto(`${BASE}/p/${slug}`);
  await p2.getByLabel(/Your name/).fill("jo");
  await p2.getByRole("button", { name: "I'm keen!" }).click();
  await expect(p2.getByText("Jo is already on this plan. Is this you?")).toBeVisible();
});

test("A20: directions open in the guest's maps app", async ({ page }) => {
  const { slug } = await makePlan();
  await page.goto(`${BASE}/p/${slug}`);
  await page.getByRole("button", { name: "Open in Maps" }).click();
  const sheet = page.getByRole("dialog", { name: "Open directions in…" });
  const dest = encodeURIComponent("Cronulla Beach, Cronulla NSW");
  await expect(sheet.getByRole("link", { name: "Apple Maps" })).toHaveAttribute("href", `https://maps.apple.com/?daddr=${dest}&dirflg=d`);
  await expect(sheet.getByRole("link", { name: "Google Maps" })).toHaveAttribute("href", `https://www.google.com/maps/dir/?api=1&destination=${dest}&travelmode=driving`);
  await expect(sheet.getByRole("link", { name: "Waze" })).toHaveAttribute("href", `https://waze.com/ul?q=${dest}&navigate=yes`);
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
});

test("The response card keeps guest actions separate from the active sticker", async ({ page }) => {
  const { slug } = await makePlan();
  await joinAs(page, slug, "Alex Brown");
  const card = page.getByRole("region", { name: "Your response" });
  await expect(card.getByRole("button", { name: "Save to a free account" })).toBeVisible();
  await card.getByRole("button", { name: "Respond on someone else’s behalf" }).click();
  const form = page.getByRole("dialog", { name: "Respond on someone else’s behalf" });
  await form.getByLabel("Their name").fill("AlexandraWithAVeryLongName");
  await page.getByRole("button", { name: "Add them" }).click();
  await page.getByRole("button", { name: "Got it" }).click();
  const picker = card.getByRole("combobox", { name: "Who you're filling in for" });
  await picker.selectOption({ label: "AlexandraWithAVeryLongName" });
  await expect(card.getByRole("button", { name: "Save to a free account" })).toHaveCount(0);
  await expect(card.getByText("Filling in for AlexandraWithAVeryLongName")).toBeVisible();
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 860 });
    expect(await card.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  }
  await picker.selectOption({ label: "Alex Brown" });
  await expect(card.getByText("You are Alex Brown")).toBeVisible();
  page.once("dialog", (dialog) => dialog.dismiss());
  await card.getByRole("button", { name: "Can't make it" }).click();
  await expect(card.getByRole("button", { name: "Customise" })).toBeVisible();
});

test("Guests can subscribe to the existing event feed before replying", async ({ page }) => {
  const { slug, api } = await makePlan();
  await page.goto(BASE + "/p/" + slug);
  await page.getByRole("button", { name: "Subscribe", exact: true }).click();
  const panel = page.getByRole("dialog", { name: "Subscribe to this event" });
  const feed = BASE + "/api/v1/plans/" + slug + "/calendar.ics";
  const webcal = feed.replace("http:", "webcal:");
  await expect(panel.getByText("Apple Calendar or Outlook")).toHaveAttribute("href", webcal);
  await expect(panel.getByText("Google Calendar")).toHaveAttribute("href", "https://calendar.google.com/calendar/r?cid=" + encodeURIComponent(webcal));
  await expect(panel.getByRole("button", { name: "Copy iCal subscription link" })).toBeVisible();
  await expect(panel.getByText("Download a one-time .ics file")).toHaveCount(0);
  const response = await page.request.get(feed);
  expect(response.ok()).toBe(true);
  const data = await response.text();
  expect(data).toContain("BEGIN:VCALENDAR");
  expect(data).not.toContain("BEGIN:VEVENT");
  await api.dispose();
});
