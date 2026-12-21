import { test, expect } from "@playwright/test";
import { BASE } from "../../../playwright.config";

for (const width of [390, 1280]) test("Weekend shortcut and editable trip invitation at " + width, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {value:{writeText: async (value:string) => { document.body.dataset.copied = value; }}});
  });
  await page.goto(BASE);
  const expected = await page.locator(".miniGrid [data-date]").evaluateAll(els => els.map(e=>e.getAttribute("data-date")));
  if (width === 390) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("WebAuthn.enable");
    await cdp.send("WebAuthn.addVirtualAuthenticator", { options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
    await page.goto(BASE + "/account");
    await page.getByLabel("Display name").fill("Alex");
    await page.getByRole("button", { name: "Create free account" }).click();
    await page.getByRole("button", { name: "Skip" }).click();
  } else {
    expect((await page.request.post(BASE + "/api/v1/admin/session", {data:{token:"e2e-token"}})).ok()).toBe(true);
    await page.goto(BASE + "/admin");
  }
  await page.locator(".newEvent > summary").click();
  await page.getByLabel("Title").fill("Weekend away");
  await page.getByText("Next 4 weekends").click();
  await expect(page.getByLabel("From")).toHaveValue(expected[0]!);
  await expect(page.getByLabel("To", {exact:true})).toHaveValue(expected[7]!);
  await expect(page.locator(".dateOptions > span")).toHaveCount(8);
  await page.getByLabel("How long is it?").selectOption("2 days");
  await expect(page.locator(".dateOptions > span")).toHaveCount(4);
  if (process.env.OUT) await page.locator(".newEvent").screenshot({path:process.env.OUT + "/options-" + width + ".png"});
  await page.getByText("Link preview picture").first().click();
  await page.getByText("Beach",{exact:true}).click();
  await page.getByRole("button",{name:"Make the plan"}).click();
  const link = await page.locator(".created code").innerText();
  await page.getByText("Write invitation").click();
  const dialog = page.getByRole("dialog");
  const msg = dialog.getByLabel("Your message");
  await expect(msg).toHaveValue(/2 days in a row/);
  await expect(dialog.locator("img")).toHaveAttribute("src",/preview-beach/);
  await msg.fill("Who’s up for a weekend away?");
  await dialog.getByText("Reminder",{exact:true}).click();
  await expect(msg).toHaveValue(/replied/);
  await dialog.getByText("Invitation",{exact:true}).click();
  await expect(msg).toHaveValue("Who’s up for a weekend away?");
  if (process.env.OUT) await dialog.screenshot({path:process.env.OUT + "/invite-" + width + ".png"});
  await dialog.getByText("Copy invitation").click();
  await expect(page.locator("body")).toHaveAttribute("data-copied","Who’s up for a weekend away?\n" + link);
  expect(await dialog.evaluate(d=>d.scrollWidth-d.clientWidth)).toBe(0);
  await page.keyboard.press("Escape");
  await page.goto(link + "?tab=edit");
  await page.getByRole("button",{name:"Finalise these dates"}).first().click();
  await expect(page.getByText(/Final dates:/)).toBeVisible();
  await page.getByText("Write invitation").click();
  await expect(msg).toHaveValue(/It’s on! Weekend away · Sat .* to Sun/);
});

test("Locked invites hide the title, dates, picture, guest names and password", async ({page}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {value:{writeText: async (value:string) => { document.body.dataset.copied = value; }}});
  });
  expect((await page.request.post(BASE + "/api/v1/admin/session", {data:{token:"e2e-token"}})).ok()).toBe(true);
  const r = await page.request.post(BASE + "/api/v1/plans",{headers:{Origin:new URL(BASE).origin},data:{
    title:"Private lunch",start:"2029-03-14",end:"2029-03-18",preview:"beach",password:"privatecode",guests:["Alex Green"]
  }});
  const {slug} = (await r.json()).data;
  await page.goto(BASE + "/p/" + slug + "?tab=edit");
  await page.getByText("Write invitation").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.locator("img")).toHaveAttribute("src",/preview-sun/);
  await expect(dialog).not.toContainText(/Private lunch|2029|privatecode|Alex Green/);
  await expect(dialog.getByLabel("Your message")).toHaveValue(/separately/);
  await expect(dialog.getByLabel("Your message")).not.toHaveValue(/Private lunch|2029|privatecode|Alex Green/);
  await dialog.getByText("Copy invitation").click();
  await expect(page.locator("body")).toHaveAttribute("data-copied", await dialog.getByLabel("Your message").inputValue() + "\n" + BASE + "/p/" + slug);
});
