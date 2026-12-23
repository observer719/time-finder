import { test, expect } from "@playwright/test";
import { BASE } from "../../../playwright.config";
import { joinAs, makePlan } from "./helpers";

test("Guests can move around an event, choose their theme and return from account sign-in", async ({ page }) => {
  const { slug } = await makePlan();
  const url = BASE + "/p/" + slug;
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto(url);
  const nav = page.getByRole("navigation", { name: "Event sections" });
  for (const [label, id] of [["Carpool", "ride"], ["Bring list", "list"], ["Dates", "dates"]]) {
    await nav.getByRole("link", { name: label }).click();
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

test("An invite lets guests browse replies and the other sections before joining", async ({ page }) => {
  const { slug, api } = await makePlan({ start:"2027-02-06", end:"2027-02-10", guests:["Robin"] });
  const base = "api/v1/plans/" + slug;
  const sam = (await (await api.post(base + "/participants", { data:{name:"Sam"} })).json()).data.participant;
  expect((await api.put(base + "/participants/" + sam.id + "/responses", {
    data:[{ date:"2027-02-06", state:"free" }]
  })).ok()).toBe(true);
  const writes:string[] = [];
  page.on("request", r => { if (r.method() === "POST" && r.url().endsWith("/participants")) writes.push(r.url()); });
  await page.goto(BASE + "/p/" + slug + "?section=dates");
  const nav = page.getByRole("navigation", { name: "Event sections" });
  const first = page.locator(".dateOption").first();
  await expect(first).toContainText("Sam");
  await expect(page.locator("#dates")).toBeFocused();
  expect(await page.locator("#join").evaluate(el => el.getBoundingClientRect().top)).toBeGreaterThan((await first.boundingBox())!.y);
  await first.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  if (page.viewportSize()!.width < 900) await expect(nav).toBeHidden();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByText("Sam", {exact:true})).toBeVisible();
  await page.keyboard.press("Escape");
  for (const width of [320, 390, 820, 900, 1280, 1440]) {
    await page.setViewportSize({width, height:790});
    for (const id of ["best", "ride", "list", "dates"]) {
      const link = nav.locator('a[href*="section=' + id + '"]');
      await link.click();
      await expect(page.locator("#"+id)).toBeFocused();
      await expect(nav).toBeInViewport({ ratio:0.99 });
    }
    await expect(nav.locator('a[href*="section=dates"]')).toHaveAttribute("aria-current","location");
    if (width < 1380) {
      const box = (await nav.boundingBox())!;
      if (width < 900) expect(box.y + box.height).toBeCloseTo(790, 0);
      else expect((await page.locator("#dates").boundingBox())!.y).toBeGreaterThanOrEqual(box.y + box.height - 1);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  }
  await page.locator(".browseHint button").click();
  await expect(page.locator("#join input[autocomplete=given-name]")).toBeFocused();
  await page.locator("#join").getByRole("button", { name:"Robin" }).click();
  await expect(page.locator("#join input[autocomplete=given-name]")).toHaveValue("Robin");
  expect(writes).toHaveLength(0);
  await api.dispose();
});

test("Private replies stay private and disabled sections are omitted", async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  const {slug, api} = await makePlan({ start:"2027-02-06", end:"2027-02-10", show_results:false,
    features:{transport:false, map:false, bring_list:false} });
  const base = "api/v1/plans/" + slug + "/participants";
  const guest = (await (await api.post(base, {data:{name:"Sam Taylor"}})).json()).data.participant;
  expect((await api.put(base + "/" + guest.id + "/responses", {data:[{date:"2027-02-06", state:"free"}]})).ok()).toBe(true);
  await page.goto(BASE + "/p/" + slug + "?section=best");
  await expect(page.locator("#best")).toBeFocused();
  const nav = page.getByRole("navigation", { name: "Event sections" });
  await expect(nav.getByRole("link")).toHaveCount(3);
  const box = (await nav.boundingBox())!;
  expect(box.y + box.height).toBeCloseTo(page.viewportSize()!.height,0);
  const first = page.locator(".dateOption").first();
  await expect(first).toContainText("1 free");
  await expect(first).not.toHaveAttribute("aria-label", /Sam Taylor/);
  await first.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.locator(".guestPlan")).not.toContainText("Sam Taylor");
  await api.dispose();
});

test("After joining from below the calendar a guest returns to the dates", async ({ page }) => {
  const {slug, api} = await makePlan();
  await page.goto(BASE + "/p/" + slug);
  await page.locator(".browseHint button").click();
  await page.getByLabel("Your name").fill("Ari");
  await page.getByRole("button", { name: "I'm keen!" }).click();
  await page.getByRole("button", { name: "Got it" }).click();
  await expect(page.locator("#dates")).toBeFocused();
  await expect(page.getByRole("heading", {name:"Your availability"})).toBeInViewport();
  await api.dispose();
});

test("The guest directory clears proposed times on phones and narrow desktop calendars", async ({page}) => {
  const {slug,api} = await makePlan({start:"2027-02-06",end:"2027-02-10"});
  await joinAs(page,slug,"Tara");
  for (const width of [320,390,820,900,1024,1280]) {
    await page.setViewportSize({width,height:850});
    const names = (await page.locator(".peopleKey").boundingBox())!;
    const next = (await page.locator(".timeSuggestions").boundingBox())!;
    expect(names.y + names.height).toBeLessThanOrEqual(next.y);
  }
  await api.dispose();
});

test("Mobile organisers have one bottom menu that clears settings inputs", async ({page})=>{
  const {slug,api,secret} = await makePlan();
  await page.setViewportSize({width:390,height:844});
  await page.goto(BASE + "/p/" + slug + "?tab=edit#" + secret);
  const nav = page.getByRole("navigation",{name:"Event sections"});
  await expect(nav).toHaveCount(1);
  await nav.getByRole("link",{name:"Settings"}).click();
  await expect(page.locator("#settings")).toBeFocused();
  const box = (await nav.boundingBox())!;
  expect(box.y + box.height).toBeCloseTo(844,0);
  const title = page.locator("#settings").getByLabel("Title", {exact:true});
  await title.focus();
  await expect(nav).toBeHidden();
  await title.blur();
  await expect(nav).toBeVisible();
  await api.dispose();
});
