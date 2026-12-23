import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "@playwright/test";
import { BASE } from "../../../playwright.config";

const FOUND = [
  { id: 1, name: "Cronulla Beach", admin1: "New South Wales", country: "Australia", lat: -34.0373, lon: 151.17226, kind: "beach" },
  { id: 2, name: "Cronulla", admin1: "New South Wales", country: "Australia", lat: -34.06251, lon: 151.14961, kind: "suburb" },
];

test("A31: search for the plan's place, then move the pin by tap, drag and keys", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 }), page = await ctx.newPage();
  const errors: string[] = [], outside: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("request", (r) => { if (!r.url().startsWith(new URL(BASE).origin) && !/^(blob|data):/.test(r.url())) outside.push(r.url()); });
  await page.route("**/api/v1/places/search*", (r) => r.fulfill({ json: { data: FOUND, error: null } }));
  expect((await page.request.post(`${BASE}/api/v1/admin/session`, { data: { token: "e2e-token" } })).ok()).toBe(true);
  await page.goto(`${BASE}/admin`);
  await page.getByText("+ New plan").click();
  await page.getByLabel("Title").fill("Pin test");
  await page.getByLabel("From").fill("2027-01-16");
  await page.getByLabel("To", { exact: true }).fill("2027-01-17");
  const place = page.getByRole("combobox", { name: "Place" });
  await place.fill("cronu");
  await expect(page.getByRole("listbox").getByRole("option")).toHaveCount(2);
  await place.press("ArrowDown");
  await place.press("Enter");
  await expect(place).toHaveValue("Cronulla Beach");
  await expect(page.getByLabel("Address or suburb")).toHaveValue("New South Wales, Australia");
  const pin = page.getByRole("button", { name: /^Pin for the plan's place/ }), map = page.locator(".pinmap");
  await expect(pin).toBeVisible();
  await map.scrollIntoViewIfNeeded();
  await page.waitForLoadState("networkidle");
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze()).violations.map((v) => `${v.id}: ${v.nodes[0].target}`)).toEqual([]);
  if (process.env.OUT) await page.screenshot({ path: `${process.env.OUT}/place-pin-phone.png` });

  const [made] = await Promise.all([page.waitForResponse((r) => r.url().endsWith("/api/v1/plans") && r.request().method() === "POST"), page.getByRole("button", { name: "Make the plan" }).click()]);
  expect(made.status()).toBe(201);
  const slug = (await made.json()).data.slug as string;
  const point = async () => (await (await page.request.get(`${BASE}/api/v1/plans/${slug}`)).json()).data.plan as { location_point: { lat: number; lon: number }; location_pinned: boolean };
  expect(await point()).toMatchObject({ location_point: { lat: -34.0373, lon: 151.17226 }, location_pinned: true });

  await page.goto(`${BASE}/p/${slug}?tab=edit`);
  const save = async () => { await Promise.all([page.waitForResponse((r) => r.request().method() === "PATCH" && r.ok()), page.getByRole("button", { name: "Save settings" }).click()]); return (await point()).location_point; };
  await expect(pin).toBeVisible();
  await map.scrollIntoViewIfNeeded();
  await map.click({ position: { x: 60, y: 60 } });
  const tapped = await save();
  expect(tapped.lat).toBeGreaterThan(-34.0373);
  expect(tapped.lon).toBeLessThan(151.17226);

  // Save settings can scroll the pin above the viewport. Raw mouse coordinates never auto-scroll.
  await map.scrollIntoViewIfNeeded();
  await expect(pin).toBeInViewport({ ratio: 1 });
  const b = (await pin.boundingBox())!, x = b.x + b.width / 2, y = b.y + b.height / 2;
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 60, y + 50, { steps: 8 }); await page.mouse.up();
  const dragged = await save();
  expect(dragged.lon).toBeGreaterThan(tapped.lon);
  expect(dragged.lat).toBeLessThan(tapped.lat);

  await pin.focus();
  await page.keyboard.press("ArrowUp");
  const keyed = await save();
  expect(keyed.lat).toBeGreaterThan(dragged.lat);

  await page.getByRole("button", { name: /Open in Maps/ }).click();
  await expect(page.getByRole("link", { name: "Google Maps" })).toHaveAttribute("href", new RegExp(`destination=${keyed.lat},${keyed.lon}&`));
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  expect([errors, outside]).toEqual([[], []]);
  await ctx.close();
});
