import { test, expect, type Page } from "@playwright/test";
import { BASE } from "../../../playwright.config";

const OUT = process.env.OUT;
const signUp = async (page: Page) => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", { options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  await page.goto(`${BASE}/account`);
  await page.getByLabel("Display name").fill("Morgan");
  await page.getByRole("button", { name: "Create free account" }).click();
  await page.getByRole("button", { name: "Skip" }).click();
};
/** A photo the size a phone takes, made here. */
const photo = (page: Page) => page.evaluate(async () => {
  const c = document.createElement("canvas"); c.width = 3000; c.height = 4000;
  const g = c.getContext("2d")!; g.fillStyle = "#2f9fd0"; g.fillRect(0, 0, 3000, 4000); g.fillStyle = "#ffcf4a"; g.beginPath(); g.arc(1500, 2000, 600, 0, 7); g.fill();
  return c.toDataURL("image/png").split(",")[1];
}).then((b) => ({ name: "IMG_1234.png", mimeType: "image/png", buffer: Buffer.from(b, "base64") }));

for (const width of [390, 1280]) test(`A47: the organiser picks the link preview picture or uploads one (${width})`, async ({ page, request }) => {
  await page.setViewportSize({ width, height: 844 });
  await signUp(page);
  const made = await page.request.post(`${BASE}/api/v1/plans`, { data: { title: "Beach Day", start: "2027-05-10", end: "2027-05-14" }, headers: { Origin: new URL(BASE).origin } });
  const { slug } = (await made.json()).data;
  // A chat app: no cookies, and it only reads the page's text.
  const seen = async (name = "og:image") => (await (await request.get(`${BASE}/p/${slug}`, { headers: { "user-agent": "WhatsApp/2.24.1 A" } })).text()).match(new RegExp(`"${name}" content="([^"]*)"`))![1];
  const local = (url: string) => BASE + url.slice(url.search(/\/(assets|preview)\//));

  await page.goto(`${BASE}/p/beach-day-${slug}?tab=edit`);
  await expect(page.locator(".linkbox code")).toContainText(`/p/beach-day-${slug}`);
  const picker = page.getByRole("group", { name: "Link preview picture" });
  await expect(picker.getByRole("radio", { name: "When are you free?" })).toBeChecked();
  await picker.getByText("Beach", { exact: true }).click();
  await expect.poll(() => seen()).toContain("/assets/preview-beach-1.png");
  const ready = await request.get(local(await seen()));
  expect([ready.status(), ready.headers()["content-type"]]).toEqual([200, "image/png"]);

  await picker.locator("input[type=file]").setInputFiles(await photo(page));
  await expect(picker.getByRole("radio", { name: "Your photo" })).toBeChecked();
  const jpeg = await request.get(local(await seen()));
  expect([jpeg.status(), jpeg.headers()["content-type"]]).toEqual([200, "image/jpeg"]);
  // The browser can draw what the server rebuilt, at the right size.
  expect(await picker.getByText("Your photo", { exact: true }).locator("..").locator("img").evaluate(async (i: HTMLImageElement) => { await i.decode(); return [i.naturalWidth, i.naturalHeight]; })).toEqual([1200, 630]);
  await picker.scrollIntoViewIfNeeded();
  await picker.locator("img").evaluateAll((all) => Promise.all(all.map((i) => { (i as HTMLImageElement).loading = "eager"; return (i as HTMLImageElement).decode(); })));
  if (OUT) await picker.screenshot({ path: `${OUT}/preview-picker-${width}.png` });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

  await picker.locator("input[type=file]").setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hello") });
  await expect(picker.getByRole("alert")).toContainText("isn't a photo");
  await picker.getByText("Hike", { exact: true }).click();
  await expect(picker.getByRole("radio", { name: "Your photo" })).toHaveCount(0);
  await expect.poll(() => seen()).toContain("preview-hike-1.png");
});

test("A47: a new event can start with its own picture, and an old link still opens", async ({ page, request }) => {
  await signUp(page);
  await page.getByText("+ New plan").click();
  const form = page.locator("form", { has: page.getByRole("button", { name: "Make the plan" }) });
  await form.getByLabel("Title").fill("Pool Party");
  await form.getByRole("button", { name: "7 days" }).click();
  await form.locator("summary", { hasText: "Link preview picture" }).click();
  await form.locator("input[type=file]").setInputFiles(await photo(page));
  await expect(form.getByRole("radio", { name: "Your photo" })).toBeChecked();
  await form.getByRole("button", { name: "Make the plan" }).click();
  const link = await page.locator(".created code").innerText();
  expect(link).toMatch(/\/p\/pool-party-[0-9A-Za-z]{16}$/);
  const slug = link.slice(-16);
  const html = await (await request.get(`${BASE}/p/${slug}`)).text();
  expect(html).toMatch(/og:image" content="[^"]*\/preview\/[0-9A-Za-z]+\.jpg"/);
  for (const path of [slug, `pool-party-${slug}`]) {
    await page.goto(`${BASE}/p/${path}`);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Pool Party");
  }
});

test("The thumbnail designer publishes through the existing event picture upload", async ({ page, request }) => {
  await signUp(page);
  await page.getByText("+ New plan").click();
  const form = page.locator("form", { has: page.getByRole("button", { name: "Make the plan" }) });
  await form.getByLabel("Title").fill("Beach day");
  await form.getByRole("button", { name: "7 days" }).click();
  await form.getByLabel("Thumbnail text").fill("A swim?");
  await form.getByRole("button", { name: "Midnight" }).click();
  await expect(form.getByRole("img", { name: /A swim/ })).toBeVisible();
  await form.getByRole("button", { name: "Make the plan" }).click();
  const link = await page.locator(".created code").innerText();
  const html = await (await request.get(BASE + "/p/" + link.slice(-16))).text();
  expect(html).toMatch(/og:image" content="[^"]*\/preview\/[0-9A-Za-z]+\.jpg"/);
});
