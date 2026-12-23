import { test, expect, request } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { joinAs, makePlan } from "./helpers";
import { BASE } from "../../../playwright.config";

const OUT = process.env.OUT; // set it to a folder to keep screenshots

async function crowdPlan(n: number, extra = {}) {
  const plan = await makePlan({ end: "2027-01-17", most_wanted: ["BBQ", "Beach shade", "Esky", "Footy"], ...extra });
  for (const title of ["Folding chairs", "Sunscreen", "Chips", "Drinks", "Speaker", "Towels", ...Array.from({ length: 14 }, (_, i) => `Thing ${i + 1}`)]) await plan.api.post(`api/v1/plans/${plan.slug}/items`, { data: { title, qty_needed: null, list: "can_bring" } });
  for (const [i, text] of ["who's got an esky?", "meet at the surf club", "bring cash for parking", "dogs welcome!", "sunscreen!!", "train is quicker"].entries()) await plan.api.post(`api/v1/plans/${plan.slug}/notes`, { data: { text, colour: ["yellow", "pink", "blue"][i % 3] } });
  for (let i = 0; i < n; i++) {
    const c = await request.newContext({ baseURL: `${BASE}/` });
    const j = await (await c.post(`api/v1/plans/${plan.slug}/participants`, { data: { name: `${"ABCDEFGHIJKLMNOPQRSTUVWXYZ"[i % 26]}${"aeiou"[i % 5]}n ${"KLMNOPQR"[i % 8]}ee ${i}` } })).json();
    const days = ["2027-01-09", "2027-01-10", "2027-01-16", "2027-01-02", "2027-01-03"].filter((_, k) => i < [n, 9, 6, 3, 1][k]).map((date, k) => ({ date, state: k < 3 && i % 6 === 5 ? "maybe" : "free" }));
    expect((await c.put(`api/v1/plans/${plan.slug}/participants/${j.data.participant.id}/responses`, { data: days })).ok()).toBe(true);
    await c.dispose();
  }
  return plan;
}

test("A22, A23: landscape top days beside the planning flow, Group Bring List in its own rail", async ({ browser }) => {
  test.setTimeout(90_000);
  const plans = { "": await crowdPlan(14), "-busy": await crowdPlan(36), "-hidden": await crowdPlan(9, { show_results: false }) };
  for (const [w, scheme] of [[1440, "light"], [1024, "light"], [390, "light"], [390, "dark"]] as const) {
    const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, deviceScaleFactor: OUT ? 2 : 1, colorScheme: scheme });
    const heights = new Set<number>();
    for (const [kind, plan] of Object.entries(plans)) for (const who of ["guest", "organiser"] as const) {
      if (who === "organiser" && kind === "-hidden") continue;
      const page = await ctx.newPage();
      await page.goto(who === "guest" ? `${BASE}/p/${plan.slug}` : `${BASE}/a/${plan.slug}#${plan.secret}`);
      const tiles = page.locator(who === "guest" ? ".mf" : ".bestcards > .card");
      await expect(tiles.first().locator(".crowd")).toBeVisible();
      // Cards scrolled out of sight pause their animations, so those never finish.
      await page.evaluate(() => Promise.race([Promise.allSettled(document.getAnimations().map((a) => a.finished)), new Promise((r) => setTimeout(r, 1500))]).then(() => {}));
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), "no sideways page scroll").toBe(0);

      const boxes = await tiles.evaluateAll((els) => els.map((e) => { const b = e.getBoundingClientRect(); return { top: b.top, bottom: b.bottom, width: b.width, height: b.height, inside: [...e.querySelectorAll(".crowd-one, .crowd-more")].every((c) => { const r = c.getBoundingClientRect(); return r.left >= b.left && r.right <= b.right && r.top >= b.top && r.bottom <= b.bottom; }) }; }));
      for (const n of await tiles.locator(".n").all()) { await expect(n).toHaveText(/\d+ free/); expect((await n.boundingBox())!.height, "count is readable").toBeGreaterThan(14); }
      expect(await tiles.evaluateAll((els) => els.every((e) => e.scrollHeight <= e.clientHeight + 1)), "nothing spills out of a tile").toBe(true);
      expect(new Set(boxes.map((b) => Math.round(b.top))).size, "tiles in one row").toBe(1);
      expect(boxes.every((b) => b.width > b.height && b.inside)).toBe(true);
      if (who === "guest") boxes.forEach((b) => heights.add(Math.round(b.height)));
      const calendar = (await page.locator(".cal-main").boundingBox())!;
      if (who === "guest") expect(calendar.y + calendar.height).toBeLessThanOrEqual(boxes[0].top + 1);
      else expect(calendar.y).toBeGreaterThan(boxes[0].bottom - 1);

      const name = `${who}${kind}-${w}${scheme === "dark" ? "-dark" : ""}`;
      if (OUT) { await page.locator(who === "guest" ? 'section[aria-labelledby="mf-h"]' : ".cal-first > section").first().screenshot({ path: `${OUT}/mostfree-landscape-${name}.png` }); if (!kind && scheme === "light") await page.screenshot({ path: `${OUT}/rails-${who}-${w}.png`, fullPage: w === 390 }); }

      const rail = page.getByRole("complementary", { name: "Group Bring List" }), cards = rail.locator("> .card");
      await expect(cards).toHaveCount(1);
      await expect(cards.getByRole("heading", { name: "Group Bring List" })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Board" })).toHaveCount(0);
      if (w >= 900) {
        for (const i of [0]) {
          const top = await page.evaluate(() => scrollY); // taking pictures can scroll a little first
          const box = (await cards.nth(i).boundingBox())!;
          await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
          await page.mouse.wheel(0, 5000);
          await expect.poll(() => cards.nth(i).evaluate((e) => e.scrollHeight > e.clientHeight && e.scrollTop + e.clientHeight >= e.scrollHeight - 2)).toBe(true);
          await page.mouse.wheel(0, 5000);
          expect(await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(scrollY)))))).toBe(top);
        }
      }
      await tiles.first().getByRole("button", { name: /Who's free/ }).or(tiles.first().and(page.locator(".mf"))).click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await page.close();
    }
    expect(heights.size, "same tile height however many are free").toBe(1);
    await ctx.close();
  }
});

test("A25: one Getting there card, where cars and map point at each other", async ({ browser }) => {
  test.setTimeout(60_000);
  const { slug, secret } = await makePlan();
  const ids: Record<string, string> = {};
  for (const [name, body] of [["Sam Moss", { ride: "driving", postcode: "2560", seats: 3 }], ["Kit Vale", { ride: "driving", postcode: "2150", seats: 2 }], ["Ana Roy", { ride: "need_lift", postcode: "2000" }], ["Bo Lin", { ride: "need_lift", postcode: "2076" }], ["Cy Orr", { ride: "own_way" }]] as const) {
    const c = await request.newContext({ baseURL: `${BASE}/` });
    ids[name] = (await (await c.post(`api/v1/plans/${slug}/participants`, { data: { name } })).json()).data.participant.id;
    expect((await c.patch(`api/v1/plans/${slug}/participants/${ids[name]}`, { data: body })).ok()).toBe(true);
    if (name === "Ana Roy") expect((await c.put(`api/v1/plans/${slug}/carpool/${ids["Sam Moss"]}`, { data: { rider_id: ids[name] } })).ok()).toBe(true);
    await c.dispose();
  }
  for (const [w, scheme, who] of [[1440, "light", "guest"], [1024, "light", "guest"], [390, "light", "guest"], [390, "dark", "guest"], [1440, "light", "organiser"]] as const) {
    const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, deviceScaleFactor: OUT ? 2 : 1, colorScheme: scheme });
    const page = await ctx.newPage();
    if (who === "guest") await joinAs(page, slug, `Guest ${w} ${scheme}`); else await page.goto(`${BASE}/a/${slug}#${secret}`);
    const card = page.getByRole("region", { name: "Getting there" });
    await card.scrollIntoViewIfNeeded();
    await expect(card.locator(".summary")).toHaveText("2 driving · 4 seats free · 1 making their own way · 1 needs a ride");
    if (who === "guest") await expect(card.getByRole("button", { name: "Pick how you're getting there" })).toBeVisible();
    // A46: each way of getting there has its own area. Guests never learn who is making their own way.
    const way = (name: string) => card.getByRole("region", { name });
    await expect(way("Driving")).toContainText("Sam Moss");
    await expect(way("Need a lift")).not.toContainText("Sam Moss");
    await expect(way("Public transport")).toContainText("Nobody yet");
    await expect(way("Making their own way")).toContainText("1");
    const own = await way("Making their own way").innerText(), unsaid = (await way("Haven't said yet").count()) ? await way("Haven't said yet").innerText() : "";
    if (who === "guest") expect(`${own} ${unsaid}`).not.toContain("Cy Orr"); else expect(own).toContain("Cy Orr");
    const bubble = (pc: string) => card.getByRole("button", { name: new RegExp(`^${pc} .*: 1 person`) });
    await expect(bubble("2560")).toBeVisible();
    const list = (await card.locator(".getting-list").boundingBox())!, map = (await card.locator(".map").boundingBox())!;
    if (w >= 1024) { expect(list.x).toBeGreaterThan(map.x + map.width); expect(Math.round(map.height)).toBe(320); } else { expect(list.y).toBeGreaterThan(map.y + map.height); expect(Math.round(map.height)).toBe(160); }

    // A driver lights up their own postcode and their riders', and fades the rest.
    const sam = card.getByRole("button", { name: /Sam Moss drives from 2560/ });
    const pressed = async (want: string[]) => { for (const pc of ["2560", "2000", "2150", "2076"]) await expect(bubble(pc)).toHaveAttribute("aria-pressed", String(want.includes(pc))); };
    await sam.click();
    await pressed(["2560", "2000"]);
    await expect(bubble("2150")).toHaveClass(/dim/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
    expect((await new AxeBuilder({ page }).include(".getting").withTags(["wcag2a", "wcag2aa"]).analyze()).violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);
    const name = `${who}-${w}${scheme === "dark" ? "-dark" : ""}`;
    if (OUT) { await page.waitForLoadState("networkidle"); await card.screenshot({ path: `${OUT}/gettingthere-${name}.png` }); }
    await sam.click();
    await pressed([]);

    if (w === 390) {
      const open = card.getByRole("button", { name: "Open the map full screen" });
      await open.click();
      const full = page.getByRole("dialog", { name: "Map" });
      await expect(full.getByRole("button", { name: "Close map" })).toBeFocused();
      expect((await full.boundingBox())!).toMatchObject({ x: 0, y: 0, width: 390, height: 900 });
      await full.getByRole("button", { name: /^2560/ }).click();
      await expect(full.locator(".picked")).toContainText("2560");
      if (OUT) { await page.waitForLoadState("networkidle"); await page.screenshot({ path: `${OUT}/gettingthere-${name}-full.png` }); }
      await page.keyboard.press("Escape");
      await expect(full).toHaveCount(0);
      await expect(open).toBeFocused();
    } else {
      await bubble("2150").click();
      await expect(card.locator(".driver", { hasText: "Kit Vale" })).toHaveClass(/\bon\b/);
      await bubble("2150").click();
      await pressed([]);
    }
    if (who === "organiser") {
      await card.getByRole("button", { name: "Take Ana Roy out of Sam Moss's car" }).click();
      await expect(card.locator(".summary")).toContainText("5 seats free");
    }
    await ctx.close();
  }
});
