import { test, expect, type Page } from "@playwright/test";

// The other suites reduce motion, which turns every flight into a jump.
test.use({ contextOptions: { reducedMotion: "no-preference" } });
test.skip(({ isMobile }) => isMobile, "Phones hide the map behind the list");

/** Serves an empty street map and records the zoom level of each tile request. */
async function recordLevels(page: Page) {
  const levels: number[] = [];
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
    const level = /\/planet\/(\d+)\//.exec(url)?.[1];
    if (level) levels.push(Number(level));
    return route.fulfill({ headers, body: "" });
  });
  await page.goto("/?date=2026-06-30");
  await expect(page.locator(".loading")).toHaveCount(0);
  await expect.poll(() => levels.length).toBeGreaterThan(0);
  await page.waitForTimeout(500);
  levels.length = 0;
  return levels;
}

test("a flight only downloads tiles for the view where it stops", async ({
  page,
}) => {
  const levels = await recordLevels(page);
  await page.getByLabel("Search holdings").fill("Americas Tower");
  await expect.poll(() => levels).toContain(12);
  await page.waitForTimeout(1200);
  await page.locator(".property").first().click();
  await expect.poll(() => levels).toContain(14);
  await page.waitForTimeout(1200);
  expect([...new Set(levels)].sort()).toEqual([12, 14]);
});

test("a reader who stops the flight gets the tiles in view", async ({
  page,
}) => {
  const levels = await recordLevels(page);
  const box = await page.locator("canvas").boundingBox();
  if (!box) throw Error("Missing canvas");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.getByLabel("Search holdings").fill("Americas Tower");
  await page.waitForTimeout(450);
  expect(levels).toEqual([]);
  await page.mouse.wheel(0, 40);
  await expect.poll(() => levels.length).toBeGreaterThan(0);
  await page.waitForTimeout(500);
  expect(Math.max(...levels)).toBeLessThan(12);
});
