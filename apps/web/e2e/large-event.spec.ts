import { expect, test, type Page, request } from "@playwright/test";
import { BASE } from "../../../playwright.config";
import type { Person, PlanView } from "../src/lib/types";
import { joinAs, makePlan, waitSaved } from "./helpers";

// Simulate more guests than the join API allows without changing its limit.
async function largeEvent(page: Page, role: "visitor" | "guest" | "organiser") {
  const { slug, secret, api } = await makePlan({ start: "2028-02-04", end: "2028-02-13" });
  await api.dispose();
  await page.route("**/api/v1/plans/" + slug, async route => {
    const response = await route.fetch();
    const body = await response.json();
    const view: PlanView = body.data;
    const updated_at = view.plan.updated_at;
    view.participants = Array.from({length:100}, (_,i): Person => ({
      id: "guest" + i, name: i === 0 ? "Z".repeat(80) : i === 1 ? "Zoë O’Connor" : "Guest " + i,
      sticker: {kind:"initials", value:"G", colour:"sky"}, ride:i < 12 ? "driving" : i < 31 ? "need_lift" : null,
      seats:i < 12 ? 3 : null, postcode:null, must_come:i === 1, declined:false,
      added_by:null, added_by_sticker:null, updated_at, answered:true,
    }));
    for (const {id,ride} of view.participants) {
      if (ride === "driving") view.carpool.drivers.push({id,postcode:null,seats:3,riders:[],seats_left:3});
      if (ride === "need_lift") {
        view.carpool.need_lift.push({id,postcode:null,driver_id:null});
        view.carpool.still_need_lift.push(id);
      }
    }
    Object.assign(view.carpool.summary,{driving:12,seats_free:36,need_lift:19});
    for (const day of view.days) {
      const people: NonNullable<typeof day.people> = { free:[], maybe:[], busy:[], unknown:[] };
      view.participants.forEach(({id},i) => {
        const state = day.date === view.plan.dates[0] || i < 50 ? "free" : i < 70 ? "maybe" : i < 80 ? "busy" : "unknown";
        people[state].push(id);
        if (state !== "unknown") view.responses.push({participant_id:id,date:day.date,state,updated_at,note:i ? null : "M".repeat(80)});
      });
      Object.assign(day,{people,score:people.free.length,free:people.free.length,maybe:people.maybe.length,busy:people.busy.length,unknown:people.unknown.length});
    }
    view.overview = view.days.slice(0,3);
    if (role === "guest") Object.assign(view.me,{participant_ids:["guest1"],editable_ids:["guest1"]});
    await route.fulfill({response,json:body});
  });
  await page.goto(BASE + "/p/" + slug + (role === "organiser" ? "?tab=edit#" + secret : "?section=dates"));
  await expect(page.locator(".peopleKey h3")).toContainText("100");
  await page.evaluate(() => document.fonts.ready);
}

async function fits(page: Page) {
  await expect.poll(() => page.evaluate(() => {
    const root = document.documentElement;
    const boxes = [root, ...document.querySelectorAll(".peopleKey,.guestGroups,.dateOption,.sheet,.dayReplies,.driver,.getting-list,.cellwrap,.heat-grid .cell")];
    return boxes.filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.className || el.tagName);
  })).toEqual([]);
}

test("100 guests fit from narrow phones to desktop and every date reply is reachable", async ({page}) => {
  test.setTimeout(60_000);
  await largeEvent(page,"visitor");
  await expect(page.getByText("Guest list full")).toBeVisible();
  await expect(page.locator("#join")).toHaveCount(0);
  await expect(page.getByText("Join the event to add an item.")).toHaveCount(0);
  await page.getByRole("button",{name:"Month",exact:true}).click();
  const tile = page.locator('.cellwrap:has(.cell[data-date="2028-02-04"])');
  for (const width of [320,390,768,1024,1440]) {
    await page.setViewportSize({width,height:844});
    await page.emulateMedia({colorScheme:width === 390 || width === 1024 ? "dark" : "light"});
    await fits(page);
    await expect.poll(() => page.locator(".peopleKey h3 span").evaluate(e => e.clientHeight)).toBeLessThan(32);
    await expect.poll(() => tile.evaluate(el => {
      const chip = el.querySelector(".chip");
      if (!chip) return 0;
      const box = el.getBoundingClientRect(), badge = chip.getBoundingClientRect();
      if (badge.right > box.right || badge.bottom > box.bottom || badge.left < box.left || badge.top < box.top) return 0;
      return el.querySelectorAll(".dayGuest").length + Number(chip.textContent);
    })).toBe(100);
    await tile.locator(".chip").click();
    await expect(page.locator(".replyGroups li")).toHaveCount(100);
    await fits(page);
    await page.keyboard.press("Escape");
  }
  await page.getByRole("button",{name:"List",exact:true}).click();
  await page.locator(".dateOption").nth(1).click();
  for (const [filter,count] of Object.entries({free:50,maybe:20,busy:10,unknown:20})) {
    await page.getByLabel("Filter date replies").selectOption(filter);
    await expect(page.locator(".replyGroups li")).toHaveCount(count);
  }
  await page.getByLabel("Search date replies").fill("Guest 99");
  await expect(page.locator(".replyGroups li")).toContainText("Guest 99");
  await page.keyboard.press("Escape");
});

test("full event keeps guest editing, search and lift filters available", async ({page}) => {
  await largeEvent(page,"guest");
  await expect(page.getByText(/Respond on someone else/)).toHaveCount(0);
  await page.locator(".dateOption").first().click();
  await expect(page.getByRole("group",{name:"Your answer"})).toBeVisible();
  await page.keyboard.press("Escape");
  const key = page.locator(".peopleKey");
  const filter = key.getByLabel("Filter calendar guests");
  await filter.selectOption("waiting");
  await expect(key.locator(".peopleRows button")).toHaveCount(19);
  await key.getByRole("searchbox").fill("oconnor zoe");
  await expect(key.getByText("No matches")).toBeVisible();
  await filter.selectOption("offering");
  await expect(key.locator(".peopleRows button")).toHaveCount(1);
  await key.getByRole("button",{name:/View details for Zoë/}).click();
  await expect(page.getByRole("dialog")).toContainText("Zoë O’Connor");
  await page.keyboard.press("Escape");
  await key.getByRole("searchbox").fill("");
  await expect(key.locator(".peopleRows button")).toHaveCount(12);
  await key.getByText("Reset").click();
  await expect(key.locator(".peopleRows button")).toHaveCount(100);
  await fits(page);
});

test("organiser can scroll and filter 100 answers without losing the name or date", async ({page}) => {
  await largeEvent(page,"organiser");
  const matrix = page.locator(".matrix");
  for (const width of [320,390,768,1024,1440]) {
    await page.setViewportSize({width,height:844});
    await fits(page);
    await expect.poll(() => matrix.evaluate(el => {
      el.scrollTo({left:el.scrollWidth,top:el.scrollHeight,behavior:"instant"});
      const box = el.getBoundingClientRect();
      const left = el.querySelector("tbody tr:last-child th")!.getBoundingClientRect();
      const top = el.querySelector("thead th:last-child")!.getBoundingClientRect();
      return el.scrollTop > 0 && Math.abs(box.top-top.top) < 3 && Math.abs(box.left-left.left) < 3 && left.width < box.width/2;
    })).toBe(true);
  }
  await page.getByLabel("Filter answer table").selectOption("must");
  await expect(matrix.locator("tbody tr")).toHaveCount(1);
  await expect(matrix).toContainText("Zoë O’Connor");
  await page.getByLabel("Search people").fill("guest 99");
  await expect(page.locator(".managePeople li")).toHaveCount(1);
});

test("the actual join limit keeps private replies hidden and existing edits open", async ({page,browser}) => {
  const {slug, api} = await makePlan({start:"2028-02-04",end:"2028-02-10",show_results:false});
  const path = "api/v1/plans/" + slug + "/participants";
  for (let i=1; i<50; i++) {
    const ctx = await request.newContext({baseURL:BASE + "/"});
    const join = await ctx.post(path,{data:{name:"Private guest " + i}});
    expect(join.ok()).toBe(true);
    await ctx.dispose();
  }
  await api.dispose();
  await joinAs(page,slug,"Last guest");
  await page.locator(".dateOption").first().click();
  await page.getByRole("group",{name:"Your answer"}).getByRole("button",{name:"Free",exact:true}).click();
  await expect(page.locator(".dateOption").first()).toHaveAttribute("data-reply","free");
  await waitSaved(page);
  const visitor = await browser.newPage();
  await visitor.goto(BASE + "/p/" + slug);
  await expect(visitor.getByText("Guest list full")).toBeVisible();
  await expect(visitor.locator("#dates .guestSearch")).toHaveCount(0);
  await visitor.locator(".dateOption").first().click();
  await expect(visitor.locator(".dayReplies")).toContainText("1 free");
  await expect(visitor.locator(".dayReplies li,.sheet .guestSearch")).toHaveCount(0);
  await expect(visitor.getByRole("dialog")).not.toContainText("Last guest");
  await visitor.close();
});
