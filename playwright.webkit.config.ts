import { defineConfig, devices } from "@playwright/test";
import base from "./playwright.config";

// Opt in to WebKit for the portfolio without changing the Chromium CI run.
export default defineConfig({
  ...base,
  testMatch: /portfolio(-motion)?\.spec\.ts$/,
  workers: 1,
  use: { ...base.use, launchOptions: {} },
  projects: [
    {
      name: "desktop-webkit",
      use: {
        ...devices["Desktop Safari"],
        viewport: { width: 1440, height: 900 },
      },
    },
    { name: "iphone-webkit", use: { ...devices["iPhone 15"] } },
  ],
});
