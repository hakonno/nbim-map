import { test, expect, type Page } from "@playwright/test";

// The other suites reduce motion, which turns every flight into a jump.
test.use({ contextOptions: { reducedMotion: "no-preference" } });
test.skip(({ isMobile }) => isMobile, "Phones hide the map behind the list");

/** Serves an empty street map and records every tile request. */
async function recordTiles(page: Page) {
  const tiles: string[] = [];
  await page.route("https://tiles.openfreemap.org/**", (route) => {
    const url = route.request().url();
    const headers = { "access-control-allow-origin": "*" };
    if (url.includes("/styles/"))
      return route.fulfill({
        headers,
        json: {
          version: 8,
          glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
          sources: {
            streets: {
              type: "vector",
              tiles: ["https://tiles.openfreemap.org/planet/{z}/{x}/{y}.pbf"],
              maxzoom: 14,
            },
          },
          layers: [
            {
              id: "roads",
              type: "line",
              source: "streets",
              "source-layer": "roads",
            },
          ],
        },
      });
    if (url.includes("/planet/")) tiles.push(url);
    return route.fulfill({ headers, body: "" });
  });
  await page.goto("/?date=2026-06-30");
  await expect(page.locator(".loading")).toHaveCount(0);
  await expect.poll(() => tiles.length).toBeGreaterThan(0);
  await page.waitForTimeout(500);
  tiles.length = 0;
  return tiles;
}

/** The zoom levels that the recorded tiles belong to. */
const levels = (tiles: string[]) =>
  [...new Set(tiles.map((url) => Number(url.split("/").at(-3))))].sort(
    (a, b) => a - b,
  );

test("a flight downloads each tile where it stops once, and no others", async ({
  page,
}) => {
  const tiles = await recordTiles(page);
  await page.getByLabel("Search holdings").fill("Americas Tower");
  await expect.poll(() => levels(tiles)).toContain(12);
  await page.waitForTimeout(1200);
  await page.locator(".property").first().click();
  await expect.poll(() => levels(tiles)).toContain(14);
  await page.waitForTimeout(1200);
  expect(levels(tiles)).toEqual([12, 14]);
  expect(new Set(tiles).size).toBe(tiles.length);
});

test("a reader who stops the flight gets the tiles in view", async ({
  page,
}) => {
  // The map flies by this clock. At a quarter of the speed, a busy machine
  // stops the flight in time as well.
  await page.addInitScript(() => {
    const now = performance.now.bind(performance);
    performance.now = () => now() / 4;
  });
  const tiles = await recordTiles(page);
  const box = await page.locator("canvas").boundingBox();
  if (!box) throw Error("Missing canvas");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.getByLabel("Search holdings").fill("Americas Tower");
  // The destination loads early in the flight.
  await expect.poll(() => levels(tiles)).toEqual([12]);
  await page.waitForTimeout(300);
  tiles.length = 0;
  await page.mouse.wheel(0, 40);
  await expect.poll(() => tiles.length).toBeGreaterThan(0);
  await page.waitForTimeout(500);
  expect(Math.max(...levels(tiles))).toBeLessThan(12);
});
