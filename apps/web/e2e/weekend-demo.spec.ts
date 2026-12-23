import { test, expect } from "@playwright/test";
import { BASE } from "../../../playwright.config";

for (const width of [320, 390, 1280]) test("The weekend demo is local and resets when closed at " + width, async ({ page }) => {
  await page.setViewportSize({ width, height: 880 });
  await page.emulateMedia({ reducedMotion: "reduce", colorScheme: width === 390 ? "dark" : "light" });
  await page.goto(BASE);
  const button = page.getByRole("link", { name: "Try the demo" });
  const dialog = page.getByRole("dialog");
  const saved: string[] = [];
  page.on("request", r => { if (r.method() !== "GET") saved.push(r.url()); });
  const paper = page.locator(".paper");
  await expect(paper.locator(".stack .maybe.badge")).not.toHaveCount(0);
  await expect(paper.locator(".stack .busy.badge")).not.toHaveCount(0);
  if (process.env.OUT) await page.locator(".art").screenshot({path:process.env.OUT + "/paper-" + width + ".png"});
  await button.click();
  const days = dialog.locator(".demoDays button");
  await expect(days).toHaveCount(8);
  const initial = await page.locator(".miniGrid .replyCounts").allTextContents();
  expect(await days.locator(".replyCounts").allTextContents()).toEqual(initial);
  for (const grid of [paper.locator(".miniGrid>div"), days]) {
    expect(await grid.evaluateAll(tiles => tiles.every(tile => {
      const sum = Array.from(tile.querySelectorAll(".replyCounts span")).map(x=>Number(x.lastChild?.textContent));
      return tile.querySelectorAll(".guestPucks .badge").length >= 10
        && ["free","maybe","busy"].every((state,i)=>tile.querySelectorAll(".stack .badge."+state).length===sum[i])
        && tile.scrollWidth <= tile.clientWidth + 1;
    }))).toBe(true);
  }
  await dialog.getByRole("button", {name:"Flower"}).click();
  const choose = (name:string) => page.getByRole("group",{name:"Your answer"}).getByRole("button",{name,exact:true}).click();
  const first = days.first();
  const counts = () => first.locator(".replyCounts span").evaluateAll(els => els.map(x=>Number(x.lastChild?.textContent)));
  const original = await counts();
  const choices = ["Free", "Tentative", "Can’t make it", "Clear"];
  for (const [index,step] of choices.entries()) {
    await first.click();
    if (process.env.OUT && index === 0) await page.locator(".demoAnswer").screenshot({path:process.env.OUT + "/picker-" + width + ".png"});
    await choose(step);
    expect(await counts()).toEqual(original.map((n,i)=>n+Number(i===index)));
    await expect(first).toHaveAccessibleName(new RegExp((step === "Clear" ? "Tap to vote" : step) + "$"));
    if (index === 0) await expect(dialog.getByText("Free on 1 day")).toBeVisible();
    if (index === 1 || index === 2) {
      await expect(first.locator(".demoVote .badge i")).toHaveText(index === 1 ? "?" : "×");
      await expect(dialog.locator(".demoSummary")).toContainText(step + " on 1 day");
    }
    if (process.env.OUT && index === 1) await dialog.screenshot({path:process.env.OUT + "/dates-" + width + ".png"});
  }
  await first.click();
  await choose("Free");
  await dialog.getByText("Bring list", {exact:true}).click();
  await dialog.getByRole("button", {name:/Cold drinks/}).click();
  await expect(dialog.locator(".demoSummary")).toContainText("Cold drinks");
  if (process.env.OUT) await dialog.screenshot({path:process.env.OUT + "/bring-" + width + ".png"});
  await dialog.getByText("Carpool", {exact:true}).click();
  await dialog.getByRole("button", {name:/Alex/}).click();
  await dialog.getByRole("button", {name:/Switch car/}).click();
  await expect(dialog.locator(".demoSummary")).toContainText("Riding with Maya");
  await expect(dialog.getByRole("button", {name:/Alex/})).toContainText("2 seats left");
  if (process.env.OUT) await dialog.screenshot({path:process.env.OUT + "/ride-" + width + ".png"});
  await dialog.getByRole("button", {name:/Leave car/}).click();
  await expect(dialog.locator(".demoSummary")).toContainText("No lift chosen");
  expect(await dialog.evaluate(d => d.scrollWidth - d.clientWidth)).toBe(0);
  await dialog.getByText("Reset demo").click();
  await expect(dialog.getByRole("button", {name:"Star"})).toHaveAttribute("aria-pressed","true");
  await expect(dialog.locator(".demoSummary")).toContainText("Nothing to bring yet");
  await dialog.getByLabel("Multi-select").check();
  await first.click();
  await days.nth(1).click();
  await dialog.getByRole("button",{name:"Set availability (2)"}).click();
  await choose("Free");
  await expect(dialog.getByText("Free on 2 days")).toBeVisible();
  await dialog.getByLabel("Multi-select").check();
  await first.click();
  await days.nth(1).click();
  await dialog.getByRole("button",{name:"Set availability (2)"}).click();
  await choose("Can’t make it");
  await expect(dialog.getByText("Can’t make it on 2 days",{exact:true})).toBeVisible();
  await expect(days.locator(".demoVote .busy.badge")).toHaveCount(2);
  await page.keyboard.press("Escape");
  await button.click();
  await expect(dialog.getByRole("button",{name:/Tap to vote/})).toHaveCount(8);
  expect(saved).toEqual([]);
});
