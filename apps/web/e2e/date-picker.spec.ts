import { test, expect, request } from "@playwright/test";
import { BASE } from "../../../playwright.config";
import { day, joinAs, makePlan } from "./helpers";

test("Past weeks stay compact, and multi-select changes only the chosen upcoming dates", async ({page}) => {
  const {slug, api} = await makePlan({features:{transport:false}});
  const url = BASE + "/api/v1/plans/" + slug;
  // Fix today in the event time zone, independent of the test machine.
  await page.route(url, async r => {
    const response = await r.fetch();
    const json = await response.json();
    json.data.plan.today = "2027-01-20";
    await r.fulfill({response,json});
  });
  const base = "api/v1/plans/" + slug + "/participants";
  for(let i=0;i<13;i++) {
    const ctx=await request.newContext({baseURL:BASE + "/"});
    const id=(await (await ctx.post(base,{data:{name:"Guest " + (i+1)}})).json()).data.participant.id;
    const data = ["09","19","20","21","22","23","24","30","31"].slice(0, i<2?9:i<5?7:5)
      .map(n=>({date:"2027-01-"+n,state:i%4===1?"maybe":"free"}));
    expect((await ctx.put(base+"/"+id+"/responses",{data})).ok()).toBe(true);
    await ctx.dispose();
  }
  await joinAs(page,slug,"Alex");
  const mine=(await (await page.request.get(url)).json()).data.me.participant_ids[0];
  const path=url+"/participants/"+mine+"/responses";
  const old = {date:"2027-01-09",state:"maybe",note:"Keep this",from:"11:00",to:null};
  expect((await page.request.put(path,{headers:{origin:new URL(BASE).origin},data:[old]})).ok()).toBe(true);
  await page.reload();
  const cal = page.locator("#dates");
  const tile = (n:string) => day(page,"2027-01-"+n);
  const hit = (n:string) => tile(n).click({position:{x:10,y:12}});
  const sheet = page.getByRole("dialog");
  const writes:string[][]=[];
  page.on("request",r=>{ if(r.method()==="PUT" && r.url()===path) writes.push(r.postDataJSON()); });
  await expect(cal.getByText(/0 of 12 upcoming dates answered/)).toBeVisible();
  for (const width of [1440,1024,390,320]) {
    await page.setViewportSize({width,height:920});
    await page.emulateMedia({reducedMotion:"reduce",colorScheme:width===390?"dark":"light"});
    await page.evaluate(()=>document.fonts.ready);
    await expect(tile("09")).toHaveCSS("height","28px");
    await expect(tile("19").locator("..")).toHaveClass(/elapsed/);
    await expect(tile("20")).toHaveAttribute("aria-current","date");
    expect((await tile("20").boundingBox())!.height).toBeGreaterThan(70);
    const crowd = tile("20").locator("..");
    await expect(crowd.locator("button.chip")).toBeVisible();
    const visible = await crowd.locator(".dayGuest").count();
    expect(visible + Number((await crowd.locator("button.chip").innerText()).slice(1))).toBe(13);
    if(width===1440) expect(visible).toBeGreaterThan(4);
    if(width===390) expect(visible).toBeGreaterThan(1);
    expect(await crowd.evaluate(el => {
      const box=el.getBoundingClientRect();
      return Array.from(el.querySelectorAll(".dayGuest,.chip")).every(x=>{
        const r=x.getBoundingClientRect();
        return r.left >= box.left-1 && r.right <= box.right+1 && r.bottom<=box.bottom && r.top>box.top+18;
      });
    })).toBe(true);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBe(0);
    if(process.env.OUT) await cal.screenshot({path:process.env.OUT + "/crowded-"+width+".png"});
    await crowd.getByRole("button",{name:/Show .* more/}).click();
    await expect(sheet.getByText("Guest 13",{exact:true})).toBeVisible();
    if(process.env.OUT && width===390) await sheet.screenshot({path:process.env.OUT+"/picker.png"});
    await page.keyboard.press("Escape");
  }
  await hit("09");
  await expect(sheet).toContainText("Keep this");
  await expect(sheet.getByRole("group",{name:"Your answer"})).toHaveCount(0);
  await page.keyboard.press("Escape");
  await hit("20");
  await expect(sheet.getByRole("group",{name:"Your answer"})).toBeVisible();
  await page.keyboard.press("Escape");
  expect(writes).toHaveLength(0);
  await cal.getByLabel("Multi-select").check();
  await hit("20"); await hit("21"); await hit("22"); await hit("21");
  await expect(tile("21")).toHaveAttribute("aria-pressed","false");
  await expect(tile("20")).toHaveAttribute("aria-pressed","true");
  if(process.env.OUT) {
    await cal.screenshot({path:process.env.OUT+"/select.png"});
    await page.setViewportSize({width:1280,height:980});
    await expect(tile("20").locator("..").locator(".dayGuest").nth(3)).toBeVisible();
    await cal.screenshot({path:process.env.OUT+"/multi.png"});
  }
  await cal.getByRole("button",{name:"Set availability (2)"}).click();
  if(process.env.OUT) await sheet.screenshot({path:process.env.OUT+"/multi-picker.png"});
  await expect(sheet).toContainText("Wed 20 Jan");
  await expect(sheet).toContainText("Fri 22 Jan");
  await page.keyboard.press("Escape");
  expect(writes).toHaveLength(0);
  await cal.getByRole("button",{name:"Set availability (2)"}).click();
  await sheet.getByRole("button",{name:"Maybe",exact:true}).click();
  await expect(cal.getByText("Sweet, saved!")).toBeVisible();
  expect(writes).toHaveLength(1);
  expect(writes[0]).toContainEqual(old);
  expect(writes[0]).toHaveLength(3);
  await page.reload();
  await expect(tile("20")).toHaveAttribute("aria-label",/you're maybe/);
  await expect(tile("21")).toHaveAttribute("aria-label",/haven't said/);
  await expect(tile("22")).toHaveAttribute("aria-label",/you're maybe/);
  await api.dispose();
});

test("A finished event spanning two months has no editable dates", async ({page}) => {
  const {slug, api} = await makePlan({start:"2027-01-25",end:"2027-02-07"});
  await page.route(BASE + "/api/v1/plans/" + slug, async route => {
    const response = await route.fetch();
    const json = await response.json();
    json.data.plan.today = "2027-02-08";
    await route.fulfill({response,json});
  });
  await joinAs(page,slug,"Robin");
  const cal = page.locator("#dates");
  await expect(cal.locator(".cal-month")).toHaveCount(2);
  await expect(cal.locator(".elapsed.compactWeek button.cell")).toHaveCount(14);
  await expect(cal.getByRole("checkbox",{name:"Multi-select"})).toHaveCount(0);
  await expect(cal.getByRole("progressbar")).toHaveCount(0);
  await expect(cal.getByText("All weekends free")).toHaveCount(0);
  await day(page,"2027-02-07").click();
  const details = page.getByRole("dialog");
  await expect(details).toContainText("Past date · View only");
  await expect(details.getByRole("group",{name:"Your answer"})).toHaveCount(0);
  await api.dispose();
});

test("Guests can switch date views mid-selection, save, reopen and clear a reply", async ({ page }) => {
  const { slug, api } = await makePlan({ start: "2027-03-06", end: "2027-03-09" });
  await joinAs(page, slug, "Ari");
  const cal = page.locator("#dates");
  const first = day(page, "2027-03-06");
  const second = day(page, "2027-03-07");
  await expect(cal.locator(".dateOption")).toHaveCount(4);
  for (const width of [1280, 390, 320]) {
    await page.setViewportSize({ width, height: 850 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  }
  await cal.getByRole("checkbox", { name: "Multi-select" }).check();
  await first.click();
  await cal.getByRole("button", { name: "Month", exact: true }).click();
  await expect(first).toHaveAttribute("aria-pressed", "true");
  await second.click();
  await cal.getByRole("button", { name: "List", exact: true }).click();
  await expect(second).toHaveAttribute("aria-pressed", "true");
  await cal.getByRole("button", { name: "Set availability (2)" }).click();
  const answers = page.getByRole("group", { name: "Your answer" });
  await answers.getByRole("button", { name: "Maybe", exact: true }).click();
  await expect(cal.getByText("Sweet, saved!")).toBeVisible();
  await page.reload();
  await expect(first).toContainText("Maybe");
  await expect(second).toContainText("Maybe");
  await first.click();
  await answers.getByRole("button", { name: "Clear", exact: true }).click();
  await expect(cal.getByText("Sweet, saved!")).toBeVisible();
  await expect(first).toContainText("Choose");
  await expect(second).toContainText("Maybe");
  await api.dispose();
});
