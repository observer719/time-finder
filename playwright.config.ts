import { defineConfig, devices } from "@playwright/test";

const PORT = 8799;
export const PREFIX = "/e2e-secret-path";
export const BASE = `http://localhost:${PORT}${PREFIX}`;

export default defineConfig({
  testDir: "apps/web/e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  use: { baseURL: BASE, trace: "off" },
  projects: [
    { name: "phone", use: { ...devices["iPhone 13 Mini"], browserName: "chromium" } },
    { name: "desktop", use: { viewport: { width: 1280, height: 900 } }, testMatch: /look\.spec\.ts/ },
  ],
  webServer: {
    command: `rm -f /tmp/timefinder-e2e.db* && node apps/server/dist/index.js`,
    url: `${BASE}/healthz`,
    reuseExistingServer: false,
    env: {
      PORT: String(PORT), BASE_URL: BASE, DB_PATH: "/tmp/timefinder-e2e.db", ADMIN_BOOTSTRAP_TOKEN: "e2e-token",
      SESSION_SECRET: "e2e-session-secret-e2e-session-secret", RATE_LIMITS: "off", TRUST_PROXY: "1", NODE_ENV: "test",
    },
  },
});
