import { test, expect, type Page } from "@playwright/test";
import { blankBasemap } from "./basemap";

// A phone that changes networks loses every open connection at once, while the
// browser still says that it is online. A browser does not repeat a script or
// a stylesheet that failed.
const APP_FILES = /\/(_next\/static|holdings)\//;

/** How many times the page itself was loaded. */
function countLoads(page: Page) {
  const loads: string[] = [];
  page.on("request", (request) => {
    if (request.isNavigationRequest()) loads.push(request.url());
  });
  return loads;
}

test("the app starts by itself after every file has failed once", async ({
  page,
}) => {
  await blankBasemap(page);
  const failed = new Set<string>();
  await page.route(APP_FILES, (route) => {
    const url = route.request().url();
    if (failed.has(url)) return route.fallback();
    failed.add(url);
    return route.abort("connectionreset");
  });
  const loads = countLoads(page);
  await page.goto("/?view=map&date=2026-06-30", { waitUntil: "commit" });
  await expect(page.locator("canvas.maplibregl-canvas")).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.locator(".atlas")).toHaveCSS("display", "grid");
  await expect(page.locator(".canvas > .loading")).toHaveCount(0);
  await expect(page.locator('.workspace > [role="alert"]')).toHaveCount(0);
  expect(loads).toHaveLength(2);
});

test("a stylesheet that failed alone is repaired on a page without the app", async ({
  page,
}) => {
  let failed = false;
  await page.route("**/*.css", (route) => {
    if (failed) return route.fallback();
    failed = true;
    return route.abort("connectionreset");
  });
  await page.goto("/properties", { waitUntil: "commit" });
  await expect(page.locator("body")).toHaveCSS("margin", "0px");
});

test("a file that is gone for good does not keep reloading the page", async ({
  page,
}) => {
  await blankBasemap(page);
  await page.route("**/_next/static/chunks/*.js", (route) =>
    route.fulfill({ status: 404, body: "" }),
  );
  const loads = countLoads(page);
  await page.goto("/?date=2026-06-30", { waitUntil: "commit" });
  await expect.poll(() => loads.length).toBe(3);
  await page.waitForTimeout(2_500);
  expect(loads).toHaveLength(3);
});
