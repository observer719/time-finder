import { test, expect, request } from "@playwright/test";
import { BASE } from "../../../playwright.config";
import { day, joinAs, makePlan } from "./helpers";

test("Calendar stickers and the guest list show the same availability without voting", async ({ page }) => {
  const { slug } = await makePlan({ most_wanted: ["Ice"] });
  const names = ["Sam Taylor", "Jess Jones", "Dani", "Maya", "Ben", "Amira", "Ravi", "Em", "Liv", "Jay"];
  for (const [i, name] of names.entries()) {
    const ctx = await request.newContext({ baseURL: BASE + "/" });
    const base = "api/v1/plans/" + slug + "/participants";
    const id = (await (await ctx.post(base, { data: { name } })).json()).data.participant.id;
    const data = Array.from({length: 6}, (_, j) => ({
      date: "2027-01-" + String(i === 0 ? 1 + (j * 7) % 31 : 2 + (i * 3 + j * 7) % 30).padStart(2, "0"),
      state: j === 2 ? "busy" : j === 3 ? "maybe" : "free",
    }));
    expect((await ctx.put(base + "/" + id + "/responses", {data})).ok()).toBe(true);
    await ctx.dispose();
  }
  await joinAs(page, slug, "Alex");
  const calendar = page.locator("#dates");
  const key = calendar.getByRole("complementary", {name:"Calendar guests"});
  await expect(key.getByRole("button")).toHaveCount(11);
  for (const width of [1440, 1024, 390, 320]) {
    await page.setViewportSize({width,height:900});
    await page.evaluate(() => document.fonts.ready);
    await expect(key).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    if(width===1440) {
      const col = (await key.boundingBox())!;
      expect(col.x + col.width).toBeLessThan((await calendar.locator(".cal-grid").boundingBox())!.x);
    }
    if(process.env.OUT) await calendar.screenshot({path:process.env.OUT + "/calendar-"+width+".png"});
    const sticker = calendar.getByRole("button",{name:/View Sam Taylor on .*1 Jan, free/}).first();
    await sticker.click();
    const details = page.getByRole("dialog",{name:"Sam Taylor"});
    await expect(details).toContainText("6 of 31 dates answered");
    await expect(details).toContainText("Maybe");
    if (process.env.OUT) await details.screenshot({path:process.env.OUT + "/profile-"+width+".png"});
    await page.keyboard.press("Escape");
    await expect(day(page,"2027-01-01")).toHaveAttribute("aria-label",/haven't said/);
    await key.getByRole("button",{name:"View details for Sam Taylor"}).click();
    await expect(details).toBeVisible();
    await details.getByRole("button",{name:"Close"}).click();
  }
  await day(page,"2027-01-01").click();
  await expect(day(page,"2027-01-01")).toHaveAttribute("aria-label",/you're free/);
});

test("Hidden results never show another guest's details in the calendar", async ({page})=>{
  const {slug,api} = await makePlan({show_results:false});
  await api.post("api/v1/plans/" + slug + "/participants", {data:{name:"Sam Taylor"}});
  await joinAs(page,slug,"Alex");
  await expect(page.locator("#dates .peopleKey")).toContainText("Alex");
  await expect(page.locator("#dates")).not.toContainText("Sam Taylor");
});
