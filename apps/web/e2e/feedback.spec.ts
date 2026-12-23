import { test, expect, type Locator } from "@playwright/test";
import { BASE } from "../../../playwright.config";
import { makePlan } from "./helpers";

const feedback = "https://github.com/observer719/time-finder/issues/new/choose";
const repo = "https://github.com/observer719/time-finder";
async function checkLinks(region: Locator) {
  for (const [name, href] of [["Feedback", feedback], ["Time Finder on GitHub", repo]]) {
    const link = region.getByRole("link", { name, exact: true });
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute("href", href);
    await expect(link).toHaveAttribute("rel", /noreferrer/);
    await expect(link).toHaveAttribute("target", "_blank");
  }
}

test("Feedback and the public repository can be reached from desktop and mobile navigation", async ({page}) => {
  await page.goto(BASE);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.evaluate(() => document.fonts.ready);
  for (const width of [320,390,768,1060,1061,1200,1280,1440]) {
    await page.setViewportSize({ width, height: 880 });
    await checkLinks(page.locator("footer"));
    if (width <= 1060) {
      await page.getByRole("button",{name:"Open navigation"}).click();
      await checkLinks(page.getByRole("dialog"));
      if (width === 390 && process.env.OUT) await page.getByRole("dialog").screenshot({path: process.env.OUT + "/feedback-mobile.png"});
      await page.getByRole("button",{name:"Close",exact:true}).click();
    } else {
      await checkLinks(page.locator("header.siteHeader"));
      expect(await page.locator("header.siteHeader nav a").evaluateAll(links => links.every(a => a.getBoundingClientRect().height < 50))).toBe(true);
      if (width === 1280 && process.env.OUT) await page.locator(".siteHeader").screenshot({path: process.env.OUT + "/feedback-header.png"});
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
});

test("Public feedback links never include the event URL or referral", async ({page,context}) => {
  const {slug} = await makePlan();
  const url = BASE + "/p/" + slug;
  const outgoing: {url:string;referrer?:string}[] = [];
  await context.route("https://**github*/**", async route => {
    outgoing.push({url:route.request().url(), referrer:route.request().headers().referer});
    await route.fulfill({status:200, contentType:"text/html", body:"Feedback"});
  });
  await page.goto(url);
  await expect(page.getByLabel("Your name")).toBeVisible();
  const footer = page.locator("footer");
  await checkLinks(footer);
  expect(outgoing).toHaveLength(0);
  for (const name of ["Feedback","Time Finder on GitHub"]) {
    const popup = page.waitForEvent("popup");
    await footer.getByRole("link",{name,exact:true}).click();
    const dest = await popup;
    await dest.waitForLoadState();
    await dest.close();
  }
  expect(outgoing).toEqual([{url:feedback,referrer:undefined},{url:repo,referrer:undefined}]);
  await expect(page).toHaveURL(url);
  await page.getByRole("link",{name:"My account"}).click();
  await checkLinks(footer);
});
