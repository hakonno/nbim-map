import { defineConfig, devices } from "@playwright/test";
// An isolated checkout can run alongside an existing local preview.
const port = Number(process.env.PLAYWRIGHT_PORT ?? 3478);
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: "tests",
  workers: 2,
  reporter: "list",
  retries: process.env.CI ? 1 : 0,
  use: {
    baseURL,
    // The currency shown first follows where the reader is.
    timezoneId: "Europe/Oslo",
    trace: "retain-on-failure",
    contextOptions: { reducedMotion: "reduce" },
    launchOptions: { args: ["--enable-unsafe-swiftshader"] },
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 5"] } },
  ],
  webServer: {
    command: `npx serve out -l tcp://127.0.0.1:${port}`,
    url: baseURL,
    reuseExistingServer: !process.env.CI,
  },
});
