import { test, expect } from "@playwright/test";
import { BASE } from "../../../playwright.config";

test("A33: people see the deletion rule before signing up, and their own date after", async ({ page }) => {
  await page.goto(`${BASE}/account`);
  await expect(page.getByText("Accounts are automatically deleted two years after your last login.", { exact: true })).toBeVisible();
  const account = { id: "a", display_name: "Sam", email: null, created_at: "2026-12-20T01:00:00.000Z", last_login_at: "2026-12-20T01:00:00.000Z", delete_at: "2028-12-20T01:00:00.000Z" };
  await page.route("**/api/v1/account", (r) => r.fulfill({ json: { data: { account, joined: [], plans: [] }, error: null } }));
  await page.reload();
  await expect(page.getByText(/You last signed in on 20 December 2026/)).toBeVisible();
  await expect(page.getByText("20 December 2028")).toBeVisible();
  if (process.env.OUT) await page.screenshot({ path: `${process.env.OUT}/account-expiry.png` });
});
