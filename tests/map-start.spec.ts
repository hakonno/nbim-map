import { test, expect, type Page, type Route } from "@playwright/test";

// The map code is loaded from the page, not by these tests, so the basemap
// only needs its stylesheet: no tiles, no glyphs.
test.beforeEach(async ({ page }) => {
  await page.route("https://tiles.openfreemap.org/**", (route) =>
    route.request().url().includes("/styles/")
      ? route.fulfill({
          json: {
            version: 8,
            sources: {},
            layers: [],
            glyphs:
              "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
          },
          headers: { "access-control-allow-origin": "*" },
        })
      : route.abort(),
  );
});

async function mobileTab(page: Page, name: "Map" | "Properties") {
  const nav = page.getByRole("navigation", { name: "Mobile" });
  if (await nav.isVisible())
    await nav.getByRole("button", { name, exact: true }).click();
}

test("the map starts without waiting for a timer once its code is there", async ({
  page,
}) => {
  // Hold the disclosure back until Playwright's clock is paused. React keeps
  // a Suspense fallback (the empty one next/dynamic uses) for at least 300 ms
  // and only replaces it from a timer, so a map behind next/dynamic can never
  // ask for its style while the clock stands still. The map must not depend
  // on any timer between its code arriving and its first request.
  let answer!: () => void;
  const held = new Promise<void>((resolve) => {
    answer = resolve;
  });
  await page.route("**/holdings/2026-06-30-*.json", async (route) => {
    await held;
    await route.continue();
  });
  await page.clock.install();
  await page.goto("/?date=2026-06-30");
  await page.waitForRequest("**/holdings/2026-06-30-*.json");
  // Pause just ahead of the running fake clock: a pause target in the past
  // is refused while the clock still follows the real time.
  await page.clock.pauseAt(new Date(Date.now() + 1_000));
  answer();
  await page.waitForRequest("**/styles/positron", { timeout: 10_000 });
  await expect(page.locator("canvas.maplibregl-canvas")).toBeVisible();
});

test("a map download that fails leaves the list working and Retry recovers", async ({
  page,
}) => {
  // Identify the map's chunk by its content, not by a hashed file name: the
  // basemap URL only exists in the map's own async chunks. Blocked first,
  // passed through once the route is removed for the Retry.
  let blocked = true;
  const chunks = "**/_next/static/chunks/*.js";
  const routeMapChunk = async (route: Route) => {
    const response = await route.fetch();
    const body = await response.text();
    if (blocked && /maplibregl|positron/.test(body)) return route.abort();
    return route.fulfill({ response });
  };
  await page.route(chunks, routeMapChunk);
  await page.goto("/?date=2026-06-30");
  await expect(page.getByText("Map unavailable")).toBeVisible();
  // The portfolio behind the map keeps working while the map is down.
  await mobileTab(page, "Properties");
  await expect(page.locator(".country").first()).toBeVisible();
  await page.locator(".country").first().click();
  await expect(page.locator(".property").first()).toBeVisible();
  blocked = false;
  await page.unroute(chunks, routeMapChunk);
  await mobileTab(page, "Map");
  await page.locator(".canvas").getByRole("button", { name: "Retry" }).click();
  await expect(page.locator("canvas.maplibregl-canvas")).toBeVisible();
});

test("the start page preconnects to the origin the map asks for", async ({
  page,
}) => {
  const style = page.waitForRequest("**/styles/positron*");
  await page.goto("/?date=2026-06-30");
  const preconnect = page.locator('link[rel="preconnect"]');
  await expect(preconnect).toHaveCount(1);
  // A preconnect without crossorigin opens a connection the map's cookieless
  // request cannot reuse, so the attribute belongs to the check. An empty
  // value means "anonymous".
  await expect(preconnect).toHaveAttribute("crossorigin", /^(anonymous)?$/);
  const link = new URL((await preconnect.getAttribute("href")) ?? "").origin;
  expect(new URL((await style).url()).origin).toBe(link);
});

test("the font of the cluster numbers comes along with the map's code, once", async ({
  page,
}) => {
  const fonts: string[] = [];
  await page.route("https://tiles.openfreemap.org/fonts/**", (route) => {
    fonts.push(route.request().url());
    return route.fulfill({
      body: "",
      headers: { "access-control-allow-origin": "*" },
    });
  });
  // Without the map's code only the page itself can ask for the font.
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/_next/static/chunks/*.js", async (route) => {
    const response = await route.fetch();
    if (/maplibregl/.test(await response.text())) await held;
    await route.fulfill({ response });
  });
  await page.goto("/?date=2026-06-30");
  await expect.poll(() => fonts.length).toBe(1);
  await expect(page.locator("canvas.maplibregl-canvas")).toHaveCount(0);
  release();
  await expect(page.locator("canvas.maplibregl-canvas")).toBeVisible();
  // MapLibre needs that very file and does not download it again.
  await page.waitForTimeout(1_500);
  expect(fonts).toHaveLength(1);
});
