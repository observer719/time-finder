import { test, expect, request } from "@playwright/test";
import { BASE } from "../../../playwright.config";
import { answerDay, day, joinAs, makePlan } from "./helpers";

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
  await answerDay(page, "2027-01-01");
  await expect(day(page,"2027-01-01")).toHaveAttribute("aria-label",/you're free/);
});

test("Hidden results never show another guest's details in the calendar", async ({page})=>{
  const {slug,api} = await makePlan({show_results:false});
  await api.post("api/v1/plans/" + slug + "/participants", {data:{name:"Sam Taylor"}});
  await joinAs(page,slug,"Alex");
  await expect(page.locator("#dates .peopleKey")).toContainText("Alex");
  await expect(page.locator("#dates")).not.toContainText("Sam Taylor");
});

test("Guest sections, ride status and the desktop contents follow the event",async ({page})=>{
  const {slug,api,secret}=await makePlan({start:"2027-01-30",end:"2027-02-02",guests:["Unjoined"]});
  const base = "api/v1/plans/"+slug;
  const dates=["2027-01-30","2027-01-31","2027-02-01","2027-02-02"];
  async function guest(name:string, states:string[], patch?:object) {
    const ctx = await request.newContext({baseURL:BASE+"/"});
    const path=base+"/participants";
    const id=(await (await ctx.post(path,{data:{name}})).json()).data.participant.id;
    if (states.length) expect((await ctx.put(path+"/"+id+"/responses",{data:states.map((state,i)=>({date:dates[i],state}))})).ok()).toBe(true);
    if (patch) expect((await ctx.patch(path+"/"+id,{data:patch})).ok()).toBe(true);
    await ctx.dispose();
    return id;
  }
  const sam=await guest("Sam",["free","maybe"],{ride:"driving",seats:2,postcode:"2560"});
  await guest("Maya",["maybe"],{ride:"need_lift",postcode:"2560"});
  const alex=await guest("Alex",["busy"],{ride:"need_lift",postcode:"2560"});
  await guest("Liv",[]);
  await guest("Jess",dates.map(()=>"busy"));
  await guest("Ben",[],{declined:true});
  expect((await api.put(base+"/carpool/"+sam,{data:{rider_id:alex}})).ok()).toBe(true);
  await page.setViewportSize({width:1650,height:995});
  await page.goto(BASE+"/p/"+slug);
  const key=page.getByRole("complementary",{name:"Calendar guests"});
  const group=(name:string)=>key.getByRole("group",{name,exact:true});
  const person=(name:string)=>key.getByRole("button",{name:"View details for "+name});
  await expect(group("Answered")).toContainText("Alex");
  await expect(group("Not answered yet")).toContainText("Liv");
  await expect(group("Not available at all").getByRole("button")).toHaveCount(2);
  await expect(key).not.toContainText("Unjoined");
  const nav=page.getByRole("navigation",{name:"Event sections"});
  await nav.getByText("Calendar",{exact:false}).click();
  await expect(page.locator("#dates")).toBeFocused();
  await person("Sam").hover();
  await expect(key.getByRole("tooltip")).toHaveText("Driving · 1 seat free");
  if(process.env.OUT) await page.screenshot({path:process.env.OUT+"/sections.png"});
  await person("Alex").focus();
  await expect(key.getByRole("tooltip")).toHaveText("Riding with Sam");
  await person("Maya").hover();
  await expect(key.getByRole("tooltip")).toHaveText("Needs a lift");
  await nav.getByText("Feb 2027").click();
  await expect(page.locator(".cal-month").last()).toBeFocused();
  await nav.getByText("Carpool",{exact:false}).click();
  await expect(page.locator("#ride")).toBeFocused();
  for(const width of [1440,390,320]){
    await page.setViewportSize({width,height:940});
    await page.emulateMedia({colorScheme:width===390?"dark":"light"});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBe(0);
    if(process.env.OUT) await page.locator("#dates").screenshot({path:process.env.OUT+"/guest-list-"+width+".png"});
    await person("Maya").click();
    await expect(page.getByRole("dialog")).toContainText("Needs a lift");
    await page.keyboard.press("Escape");
  }
  await page.goto(BASE+"/a/"+slug+"#"+secret);
  await expect(group("Not answered yet")).toContainText("Unjoined");
  await api.dispose();
});
