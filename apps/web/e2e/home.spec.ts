import { test, expect, type Page } from "@playwright/test";
import { BASE } from "../../../playwright.config";

const reply = (page: Page, data: unknown) => page.route("**/api/v1/open", (r) => r.fulfill({ json: { data, error: null } }));

test("A36: the landing page leads into the app, and fits a phone", async ({ page }) => {
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(BASE);
    await expect(page.getByRole("heading", { name: "Find a day that clicks." })).toBeVisible();
    await expect(page.getByRole("link", { name: "GeoNames" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    if (width === 1280) {
      const heights = await page.locator(".pitch .actions > *").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().height)));
      expect(new Set(heights).size).toBe(1);
    }
    if (process.env.OUT) await page.screenshot({ path: `${process.env.OUT}/landing-${width}.png`, fullPage: true });
  }
  await page.getByRole("link", { name: "How it works" }).first().click();
  await expect(page.getByRole("heading", { name: "How it works" })).toBeInViewport();
  await page.getByRole("link", { name: "Try the demo" }).click();
  await page.getByRole("dialog").getByRole("button", { name: /Tap to vote/ }).first().click();
  await page.getByRole("group",{name:"Your answer"}).getByRole("button",{name:"Free",exact:true}).click();
  await expect(page.getByRole("dialog").getByRole("button", { name: /· Free$/ })).toHaveCount(1);
  await page.getByRole("button", { name: "Close" }).click();
  for (const name of ["Find a Time now", "New plan"]) {
    await page.goto(BASE);
    await page.getByRole("link", { name }).first().click();
    await expect(page.getByRole("button", { name: "Create free account" })).toBeVisible();
  }
});

test("A36: the sticky note opens codes, and gives nothing away when they're wrong", async ({ page }) => {
  await page.goto(BASE);
  const note = page.getByLabel("Note", { exact: true }), words = () => page.locator("body").innerText();
  await expect(note).toHaveAttribute("placeholder", /\n/);
  const before = await words();
  for (const wrong of ["milk and bread", ">login"]) {
    await note.fill(wrong);
    const [r] = await Promise.all([page.waitForResponse("**/api/v1/open"), note.press("Enter")]);
    expect(r.status()).toBe(404);
    await expect(note).toHaveValue(wrong);
    expect(await words()).toBe(before);
  }
  let sent = 0;
  page.on("request", (r) => void (r.url().endsWith("/open") && sent++));
  await note.fill("just a scribble");
  await note.blur();
  expect(sent).toBe(0);

  await reply(page, { go: null, links: [{ href: "/one", text: "Film & notes.mkv" }, { href: "/two", text: "Two" }] });
  await note.fill(">films");
  await note.press("Enter");
  await expect(page.getByRole("dialog").getByRole("link", { name: "Film & notes.mkv" })).toHaveAttribute("href", "/one");
  await page.getByRole("button", { name: "Close" }).click();
  await expect(note).toHaveValue("");

  await page.unroute("**/api/v1/open");
  await reply(page, { go: "/p/opened", links: [] });
  await note.fill("opened");
  await note.press("Enter");
  await page.waitForURL(`${BASE}/p/opened`);
});

test("A39: the sample calendar moves by itself, isn't clickable, and keeps still when asked", async ({ browser }) => {
  for (const reducedMotion of ["no-preference", "reduce"] as const) {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion, deviceScaleFactor: process.env.OUT ? 2 : 1 })).newPage();
    await page.clock.install();
    await page.goto(BASE);
    const paper = page.locator(".paper"), grid = () => paper.locator(".miniGrid").innerHTML();
    await expect(paper).toBeVisible();
    expect(await paper.evaluate((e) => [e.tagName, e.getAttribute("aria-hidden"), getComputedStyle(e).cursor, e.querySelectorAll("a, button, [tabindex]").length])).toEqual(["DIV", "true", "auto", 0]);
    const requests: string[] = [];
    page.on("request", (r) => requests.push(r.url()));
    const before = await grid();
    if (process.env.OUT && reducedMotion === "no-preference") await page.screenshot({ path: `${process.env.OUT}/landing-live-before.png` });
    const note = page.locator(".art textarea");
    await note.fill("still typing");
    await page.clock.runFor(40_000);
    if (reducedMotion === "reduce") expect(await grid()).toBe(before);
    else expect(await grid()).not.toBe(before);
    await expect(note).toHaveValue("still typing");
    expect(requests).toEqual([]);
    if (process.env.OUT && reducedMotion === "no-preference") { await note.fill(""); await page.screenshot({ path: `${process.env.OUT}/landing-live-after.png` }); }
    await paper.click({ position: { x: 60, y: 60 } });
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.getByRole("link", { name: "Try the demo" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.context().close();
  }
});

test("Each outing rotates with ten guests and stays put during a demo", async ({page}) => {
  await page.emulateMedia({reducedMotion:"no-preference"});
  await page.clock.install({time:new Date("2027-03-03T05:00:00Z")});
  await page.goto(BASE);
  const title = page.locator(".paperTitle b");
  const initial = await title.innerText();
  await page.clock.runFor(13_000);
  await expect(title).not.toHaveText(initial);
  await page.getByRole("button",{name:"Pause calendar examples"}).click();
  const grid = page.locator(".miniGrid");
  const paused = await grid.innerHTML();
  await page.clock.runFor(25_000);
  expect(await grid.innerHTML()).toEqual(paused);
  const names = new Set<string>();
  for(let i=0;i<5;i++) {
    names.add(await title.innerText());
    expect(await grid.locator(".guestPucks").evaluateAll(stacks => stacks.every(row => {
      const guests = Array.from(row.querySelectorAll(".badge"),p => p.getAttribute("title")?.split(" · ")[0]);
      return new Set(guests).size >= 10;
    }))).toBe(true);
    await page.getByRole("button",{name:"Next calendar event"}).click();
  }
  expect(names.size).toBe(5);
  await page.getByRole("button",{name:"Play calendar examples"}).click();
  const active = await title.innerText();
  const demo = page.getByRole("link",{name:"Try the demo"});
  const href = await demo.getAttribute("href");
  await demo.click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button",{name:"Flower"}).click();
  await page.clock.runFor(25_000);
  await expect(dialog).toContainText(active);
  await expect(dialog.getByRole("button",{name:"Flower"})).toHaveAttribute("aria-pressed","true");
  await page.goto(new URL(href!,page.url()).href);
  await expect(dialog).toContainText(active);
});
