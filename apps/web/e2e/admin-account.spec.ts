import { execFileSync } from "node:child_process";
import { test, expect } from "@playwright/test";
import config, { BASE } from "../../../playwright.config";

test("A43: an organiser account signs in to /admin with its own passkey, only after the server grants it", async ({ page }) => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", { options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  await page.goto(`${BASE}/account`);
  await page.getByLabel("Display name").fill("Morgan");
  await page.getByRole("button", { name: "Create free account" }).click();
  await page.getByRole("button", { name: "Skip" }).click();
  await expect(page.getByRole("heading", { name: "Event history" })).toBeVisible();
  const { id } = (await (await page.request.get(`${BASE}/api/v1/account`)).json()).data.account;

  await page.goto(`${BASE}/admin`);
  const signIn = page.getByRole("button", { name: "Sign in with my Time Finder account" });
  await signIn.click();
  await expect(page.getByText("That account isn't a site organiser")).toBeVisible();

  const env = (config.webServer as { env: Record<string, string> }).env;
  expect(execFileSync("node", ["apps/server/dist/admin-grant.js", id], { env: { ...process.env, ...env } }).toString()).toContain(id);
  await signIn.click();
  await expect(signIn).toHaveCount(0);
  expect((await (await page.request.get(`${BASE}/api/v1/admin/session`)).json()).data.admin).toBe(true);
  await page.goto(`${BASE}/account`);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.getByText("This account won't be deleted for inactivity.")).toBeVisible();
});
