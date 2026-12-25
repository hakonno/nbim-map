import { test, expect, type Page, type Route } from "@playwright/test";

// A lost connection is simulated per request, and its return with the window's
// "online" event. The basemap is one mocked source, so no test here touches
// the real network.

const TILE_JSON = "https://tiles.openfreemap.org/tiles.json";
const TILE = "https://tiles.openfreemap.org/tiles/";

type Tally = {
  requests: Map<string, number>;
  failed: Set<string>;
};

/**
 * Mock the basemap: a style with one vector source, empty tiles, empty fonts.
 * Pass `refused` to answer the first tile with 403 and learn its address.
 */
async function mockBasemap(
  page: Page,
  cut: () => boolean,
  refused?: { url: string },
) {
  const tally: Tally = {
    requests: new Map(),
    failed: new Set(),
  };
  const count = (url: string) =>
    tally.requests.set(url, (tally.requests.get(url) ?? 0) + 1);
  await page.route("https://tiles.openfreemap.org/**", async (route: Route) => {
    const url = route.request().url();
    count(url);
    const cors = { "access-control-allow-origin": "*" };
    if (url.includes("/styles/"))
      return route.fulfill({
        json: {
          version: 8,
          glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
          sources: { streets: { type: "vector", url: TILE_JSON } },
          layers: [
            {
              id: "land",
              type: "fill",
              source: "streets",
              "source-layer": "land",
              paint: { "fill-color": "#e6e2dc" },
            },
          ],
        },
        headers: cors,
      });
    // A font that arrives empty draws no labels; the tile itself is fine.
    if (url.includes("/fonts/"))
      return route.fulfill({ status: 200, body: "", headers: cors });
    if (cut()) {
      tally.failed.add(url);
      return route.abort("internetdisconnected");
    }
    if (url === TILE_JSON)
      return route.fulfill({
        json: { tiles: [TILE + "{z}/{x}/{y}.pbf"], maxzoom: 14 },
        headers: cors,
      });
    if (refused && !refused.url && url.startsWith(TILE)) refused.url = url;
    if (url === refused?.url)
      return route.fulfill({ status: 403, headers: cors });
    return route.fulfill({
      status: 200,
      body: "",
      headers: { ...cors, "content-type": "application/x-protobuf" },
    });
  });
  return tally;
}

/** Tile and TileJSON requests, counted per address, since the last reset. */
const tileRequests = (tally: Tally) => {
  const byAddress = new Map<string, number>();
  for (const [url, times] of tally.requests)
    if (url.startsWith(TILE) || url === TILE_JSON) byAddress.set(url, times);
  return byAddress;
};
const reset = (tally: Tally) => tally.requests.clear();

/** Wait until the mock stops hearing requests for a while. */
async function settled(
  page: Page,
  tally: Tally,
  quiet = 500,
  timeout = 15_000,
) {
  const end = Date.now() + timeout;
  for (;;) {
    const seen = tally.requests.size;
    await page.waitForTimeout(quiet);
    if (tally.requests.size === seen) return;
    if (Date.now() > end) throw new Error("map requests never settled");
  }
}

const online = (page: Page) =>
  page.evaluate(() => window.dispatchEvent(new Event("online")));

async function mobileTab(page: Page, name: "Map" | "Properties") {
  const nav = page.getByRole("navigation", { name: "Mobile" });
  if (await nav.isVisible())
    await nav.getByRole("button", { name, exact: true }).click();
}

test("failed tiles are asked for once each when the browser is back online", async ({
  page,
}) => {
  let offline = false;
  const tally = await mockBasemap(page, () => offline);
  await page.goto("/?view=map&date=2026-06-30");
  await expect(page.locator("canvas.maplibregl-canvas")).toBeVisible();
  await settled(page, tally);
  expect(tileRequests(tally).size).toBeGreaterThan(0);

  // The browser knows that it is offline, so no pause may start.
  offline = true;
  await page.context().setOffline(true);
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  await settled(page, tally);
  const failed = [...tally.failed].filter((url) => url.startsWith(TILE));
  expect(failed.length).toBeGreaterThan(0);

  offline = false;
  reset(tally);
  await page.context().setOffline(false);
  // A weak connection can report "online" more than once.
  await online(page);
  const once = Object.fromEntries(failed.map((url) => [url, 1]));
  await expect
    .poll(() => Object.fromEntries(tileRequests(tally)))
    .toEqual(once);
  // Nothing follows, and tiles that had arrived are not asked for again.
  await page.waitForTimeout(1_500);
  expect(Object.fromEntries(tileRequests(tally))).toEqual(once);
});

test("without the online event the failed tiles come back after the pause", async ({
  page,
}) => {
  let offline = false;
  const tally = await mockBasemap(page, () => offline);
  await page.goto("/?view=map&date=2026-06-30");
  await expect(page.locator("canvas.maplibregl-canvas")).toBeVisible();
  await settled(page, tally);

  offline = true;
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  await settled(page, tally);
  const failed = [...tally.failed].filter((url) => url.startsWith(TILE));
  expect(failed.length).toBeGreaterThan(0);

  // No "online" event: the browser never noticed the break.
  offline = false;
  reset(tally);
  await expect
    .poll(() => failed.every((url) => tileRequests(tally).get(url) === 1), {
      timeout: 15_000,
    })
    .toBe(true);
});

test("a tile the server refuses is not asked for again", async ({ page }) => {
  const refused = { url: "" };
  const tally = await mockBasemap(page, () => false, refused);
  await page.goto("/?view=map&date=2026-06-30");
  await expect(page.locator("canvas.maplibregl-canvas")).toBeVisible();
  await settled(page, tally);
  expect(tally.requests.get(refused.url)).toBe(1);

  reset(tally);
  await online(page);
  // Longer than the first pause.
  await page.waitForTimeout(2_500);
  expect(tileRequests(tally).size).toBe(0);
});

test("a source whose description failed is asked for again and its tiles follow", async ({
  page,
}) => {
  // The TileJSON is the source's own description: without it no tile is ever
  // requested, and MapLibre never repeats the failed request by itself.
  let offline = true;
  const tally = await mockBasemap(page, () => offline);
  await page.goto("/?view=map&date=2026-06-30");
  await expect(page.locator("canvas.maplibregl-canvas")).toBeVisible();
  await expect.poll(() => tally.failed.size).toBeGreaterThan(0);

  offline = false;
  reset(tally);
  await online(page);
  await expect.poll(() => tileRequests(tally).get(TILE_JSON) ?? 0).toBe(1);
  // Once the description is there, the tiles it names are requested.
  await expect
    .poll(
      () =>
        [...tileRequests(tally).keys()].filter((url) => url.startsWith(TILE))
          .length,
    )
    .toBeGreaterThan(0);
});

test("a timeline step that failed shows its disclosure when the connection returns, without touching the map", async ({
  page,
}) => {
  let offline = false;
  const tally = await mockBasemap(page, () => offline);
  await page.route("**/holdings/2025-*.json", (route) =>
    offline ? route.abort("internetdisconnected") : route.fallback(),
  );
  await page.goto("/?view=map&date=2026-06-30");
  const canvas = page.locator("canvas.maplibregl-canvas");
  await expect(canvas).toBeVisible();
  const canvasNode = await canvas.elementHandle();
  await settled(page, tally);
  const box = await page.locator("canvas.maplibregl-canvas").boundingBox();
  const styles = () =>
    [...tally.requests]
      .filter(([url]) => url.includes("/styles/"))
      .reduce((sum, [, times]) => sum + times, 0);
  // Next.js keeps its own route announcer with role="alert"; scope to the app's.
  const alertBox = page.locator('.workspace > [role="alert"]');

  // The step fails while the connection is away.
  offline = true;
  await page.getByRole("button", { name: "Previous disclosure" }).click();
  await expect(alertBox).toContainText("Could not load 31 Dec 2025");

  // Back online, the disclosure arrives without a click and without a remount:
  // the same canvas, in the same place, with no second style request.
  offline = false;
  await online(page);
  await expect(alertBox).toHaveCount(0, { timeout: 8_000 });
  expect(await canvasNode?.evaluate((node) => node.isConnected)).toBe(true);
  expect(await page.locator("canvas.maplibregl-canvas").boundingBox()).toEqual(
    box,
  );
  expect(styles()).toBe(1);
  // The list shows the new disclosure's total (behind the list tab on phones).
  await mobileTab(page, "Properties");
  await expect(page.locator(".stats")).toContainText("1,388");

  // The Retry button for the data also keeps the map.
  offline = true;
  await page.getByRole("button", { name: "Previous disclosure" }).click();
  await expect(alertBox).toContainText(/Could not load/);
  offline = false;
  await alertBox.getByRole("button", { name: "Retry" }).click();
  await expect(alertBox).toHaveCount(0, { timeout: 8_000 });
  await expect(page.locator(".stats")).toContainText("1,340");
  expect(await canvasNode?.evaluate((node) => node.isConnected)).toBe(true);
  expect(styles()).toBe(1);
});

test("the map's code that could not be downloaded arrives when the connection returns, without a click", async ({
  page,
}) => {
  await mockBasemap(page, () => false);
  let blocked = true;
  const chunks = "**/_next/static/chunks/*.js";
  const routeMapChunk = async (route: Route) => {
    const response = await route.fetch();
    const body = await response.text();
    if (blocked && /maplibregl|positron/.test(body)) return route.abort();
    return route.fulfill({ response });
  };
  await page.route(chunks, routeMapChunk);
  await page.goto("/?view=map&date=2026-06-30");
  await expect(page.getByText("Map unavailable")).toBeVisible();

  blocked = false;
  await online(page);
  await expect(page.locator("canvas.maplibregl-canvas")).toBeVisible({
    timeout: 10_000,
  });
});
