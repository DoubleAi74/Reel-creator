import { defineConfig, devices } from "@playwright/test";

const port = process.env.CI_APP_PORT || "3100";
const authPort = process.env.CI_AUTH_PORT || "3101";
const chromiumExecutable = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE?.trim();
export default defineConfig({
  testDir: "./tests/browser",
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: "list",
  use: {
    actionTimeout: 10_000,
    baseURL: `http://127.0.0.1:${port}`,
    launchOptions: chromiumExecutable ? { executablePath: chromiumExecutable } : undefined,
    trace: "retain-on-failure",
  },
  projects: [
    { name: "desktop-chromium", testIgnore: "**/accounts.spec.js", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 1000 } } },
    { name: "mobile-chromium", testIgnore: ["**/session-api.spec.js", "**/accounts.spec.js"], use: { ...devices["Pixel 7"] } },
    { name: "accounts-chromium", testMatch: "**/accounts.spec.js", use: { ...devices["Desktop Chrome"], baseURL: `http://127.0.0.1:${authPort}` } },
  ],
  webServer: [{
    command: "node scripts/ci-app.mjs start",
    url: `http://127.0.0.1:${port}`,
    reuseExistingServer: false,
    timeout: 60_000,
  }, {
    command: "node scripts/ci-app.mjs start-auth",
    url: `http://127.0.0.1:${authPort}/api/auth/session`,
    reuseExistingServer: false,
    timeout: 90_000,
  }],
});
