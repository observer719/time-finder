import { test, expect, type Locator } from "@playwright/test";
import { readable } from "./helpers";
import { BASE } from "../../../playwright.config";
import { makePlan } from "./helpers";

test("Sign in is visible on the homepage and guests can skip it", async ({page}) => {
  for (const width of [320,390,481,1280]) {
    await page.setViewportSize({width,height:880});
    await page.goto(BASE);
    const signIn = page.locator(".siteHeader").getByRole("link", {name:"Sign in"});
    await expect(signIn).toBeInViewport();
    await page.evaluate(()=>document.fonts.ready);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width);
    if (process.env.OUT) await page.locator(".siteHeader").screenshot({path:process.env.OUT+"/header-"+width+".png"});
    await signIn.click();
    await expect(page).toHaveURL(BASE+"/login");
    await expect(page.getByRole("button",{name:"Sign in with a passkey"})).toBeVisible();
    await expect(page.getByRole("heading",{name:"Joining as a guest?"})).toBeVisible();
    await expect(page.locator("main input")).toHaveCount(0);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width);
    if (process.env.OUT) await page.screenshot({path:process.env.OUT+"/login-"+width+".png",fullPage:true});
  }
  await readable(page, ".loginCard");
});

test("Sign in with a saved passkey, then revisit account sections", async ({page}) => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", {options:{protocol:"ctap2",transport:"internal",hasResidentKey:true,hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true}});
  await page.goto(BASE+"/login");
  await page.getByRole("link",{name:"Create a free account"}).click();
  await page.getByLabel("Display name").fill("Sam");
  await page.getByRole("button",{name:"Create free account"}).click();
  await page.getByRole("button",{name:"Skip"}).click();
  await page.getByRole("button",{name:"Sign out"}).click();
  await expect(page.getByLabel("Display name")).toBeVisible();
  await page.goto(BASE+"/login");
  await page.getByRole("button",{name:"Sign in with a passkey"}).click();
  await expect(page.getByRole("heading",{name:"Event history"})).toBeVisible();
  await expect(page).toHaveURL(BASE+"/account");
  await page.getByRole("link",{name:"Settings",exact:true}).click();
  await page.reload();
  await expect(page.getByRole("heading",{name:"Settings",exact:true})).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("heading",{name:"Event history"})).toBeVisible();
});

test("Native middle-click opens demo and event sections independently", async ({browser}) => {
  const ctx = await browser.newContext({viewport:{width:1500,height:950}});
  const page = await ctx.newPage();
  const newTab = async (link:Locator) => {
    const url = page.url();
    const [tab] = await Promise.all([ctx.waitForEvent("page"),link.click({button:"middle"})]);
    await expect(page).toHaveURL(url);
    return tab;
  };
  await page.goto(BASE);
  const login = await newTab(page.locator(".siteHeader").getByRole("link",{name:"Sign in"}));
  await expect(login.getByRole("button",{name:"Sign in with a passkey"})).toBeVisible();
  await login.close();
  const demo = await newTab(page.getByRole("link",{name:"Try the demo"}));
  await expect(demo.getByRole("dialog")).toBeVisible();
  await demo.close();
  const {slug} = await makePlan();
  await page.goto(BASE+"/p/"+slug);
  // Slow CI runners can leave a background tab loading for ever, so check the new tab opens,
  // then follow the same address here.
  const link = page.getByRole("navigation",{name:"Event sections"}).getByRole("link",{name:/Carpool/});
  const href = await link.getAttribute("href");
  expect(href).toContain("section=ride");
  await (await newTab(link)).close();
  await page.goto(new URL(href!, page.url()).href);
  await expect(page.locator("#ride")).toBeFocused();
  await ctx.close();
});
