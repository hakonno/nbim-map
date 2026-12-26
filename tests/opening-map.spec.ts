import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import releases from "../data/releases.json";
import type { Snapshot } from "../lib/atlas";

// The picture that covers the map on `/` (components/OpeningMap.tsx) must show
// what MapLibre draws after it, and leave when that is no longer the case. `/`
// follows the newest disclosure, so expected numbers come from the archive.
const newest: Snapshot = JSON.parse(
  readFileSync("public" + releases[0].file, "utf8"),
);
const LAND = /\/world\.[^/]*svg$/;

const picture = (page: Page) => page.locator(".opening-map > div");

function gate() {
  let open!: () => void;
  const opened = new Promise<void>((resolve) => (open = resolve));
  return { open, opened };
}

/**
 * Hold the map style back until the returned function is called. It is a plain
 * sea without land or numbers, plus one source whose tiles are never answered
 * if the test asks for `tiles`.
 */
async function holdStyle(page: Page, { tiles = false } = {}) {
  const { open, opened } = gate();
  await page.route("https://tiles.openfreemap.org/**", async (route) => {
    const url = route.request().url();
    const headers = { "access-control-allow-origin": "*" };
    if (url.includes("/planet/")) return;
    if (!url.includes("/styles/")) return route.fulfill({ headers, body: "" });
    await opened;
    const planet = {
      type: "vector",
      tiles: ["https://tiles.openfreemap.org/planet/{z}/{x}/{y}.pbf"],
    };
    const land = {
      id: "land",
      type: "fill",
      source: "planet",
      "source-layer": "land",
    };
    const sea = {
      id: "sea",
      type: "background",
      paint: { "background-color": "#c9dfe9" },
    };
    await route.fulfill({
      headers,
      json: {
        version: 8,
        sources: tiles ? { planet } : {},
        glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
        layers: tiles ? [sea, land] : [sea],
      },
    });
  });
  return open;
}

/** The number of dark or light pixels that have none of their kind nearby in the other shot. */
const difference = (page: Page, ...shots: Buffer[]) =>
  page.evaluate(
    async (shots) => {
      const [a, b] = await Promise.all(
        shots.map(async (shot) => {
          const image = new Image();
          image.src = "data:image/png;base64," + shot;
          await image.decode();
          const { width, height } = image;
          const context = new OffscreenCanvas(width, height).getContext("2d")!;
          context.drawImage(image, 0, 0);
          return context.getImageData(0, 0, width, height);
        }),
      );
      // Red alone tells the dark dots from their rings and the sea. MapLibre
      // softens the edges, so a dot may end a pixel sooner. The light pixels
      // show which of two dots is on top: its ring is whole.
      const near = [-1, 0, 1].flatMap((y) =>
        [-1, 0, 1].map((x) => 4 * (y * a.width + x)),
      );
      const alone = (one: ImageData, other: ImageData) =>
        one.data.filter(
          (red, i) =>
            i % 4 === 0 &&
            near.every((step) => other.data[i + step] < 128 !== red < 128),
        ).length;
      return alone(a, b) + alone(b, a);
    },
    shots.map((shot) => shot.toString("base64")),
  );

for (const [width, height] of [
  [320, 568],
  [393, 727],
  [600, 1420],
  [1024, 700],
  [1440, 900],
  [2560, 1300],
])
  test(`the map draws the dots of the picture at ${width}x${height}`, async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "The sizes include phones.");
    await page.setViewportSize({ width, height });
    const releaseStyle = await holdStyle(page);
    await page.goto("/?tab=property");
    await page.addStyleTag({
      content: `
        .canvas > :not(.opening-map, .absolute) { display: none !important }
        .maplibregl-control-container { display: none }
        .opening-map > div { background-image: none !important }
        .opening-map i { color: transparent !important }`,
    });
    await expect(picture(page)).toBeVisible();
    const canvas = page.locator(".canvas");
    const before = await canvas.screenshot();
    releaseStyle();
    await expect(picture(page)).toBeHidden();
    const wrong = async () =>
      difference(page, before, await canvas.screenshot());
    // Browsers put the picture's dots on whole pixels, MapLibre also between
    // them. So a few pixels at an edge may differ. The smallest dot has 50.
    await expect.poll(wrong).toBeLessThan(10);
  });

test("no dot of the picture covers a number", async ({ page, isMobile }) => {
  test.skip(isMobile, "The sizes include a phone.");
  await holdStyle(page);
  for (const width of [393, 600, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/?tab=property");
    await expect(picture(page)).toBeVisible();
    // Clicks pass through the picture. Without that, a point can be looked up.
    await page.addStyleTag({
      content: ".opening-map { pointer-events: auto !important }",
    });
    const covered = await page
      .locator(".opening-map i")
      .filter({ visible: true, hasText: /\d/ })
      .evaluateAll((dots) =>
        dots
          .filter((dot) => {
            const number = document.createRange();
            number.selectNodeContents(dot);
            const { left, right, top, height } = number.getBoundingClientRect();
            return [left + 1, right - 1].some((x) => {
              const found = document.elementFromPoint(x, top + height / 2);
              return found?.closest(".opening-map") && !dot.contains(found);
            });
          })
          .map((dot) => dot.textContent),
      );
    expect(covered, `covered numbers at ${width} px`).toEqual([]);
  }
});

test("the picture counts every property and needs no script", async ({
  browser,
}) => {
  const page = await browser.newPage({ javaScriptEnabled: false });
  const land = page.waitForResponse(LAND);
  await page.goto("/");
  await expect(picture(page)).toBeVisible();
  expect((await land).ok()).toBe(true);
  const levels = await page
    .locator(".opening-map [data-level]")
    .evaluateAll((levels) =>
      levels.map((level) =>
        [...(level.children as HTMLCollectionOf<HTMLElement>)]
          // Beside the world, dots are repeated.
          .filter(({ style }) => {
            const left = Number(style.getPropertyValue("--dx"));
            return left >= 0 && left < 1;
          })
          .map((dot) => dot.textContent || "1"),
      ),
    );
  expect(levels).toHaveLength(3);
  for (const numbers of levels) {
    // Like the map, the picture rounds from 1,000 properties: 1.2k.
    const rounded = numbers.filter((n) => n.endsWith("k")).length;
    const total = numbers.reduce(
      (sum, n) => sum + parseFloat(n) * (n.endsWith("k") ? 1000 : 1),
      0,
    );
    expect(Math.abs(total - newest.points.length)).toBeLessThanOrEqual(
      50 * rounded,
    );
  }
  await page.close();
});

test("a map that is taller than the world has no picture", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "The test sets its own sizes.");
  await holdStyle(page);
  for (const [width, height] of [
    [600, 1500],
    [3840, 3000],
  ]) {
    await page.setViewportSize({ width, height });
    await page.goto("/?tab=property");
    await expect(page.locator(".opening-map")).toHaveCount(1);
    await expect(picture(page)).toBeHidden();
  }
});

test("a drag before the map style arrives removes the picture", async ({
  page,
}) => {
  await holdStyle(page);
  await page.goto("/?tab=property");
  const map = page.locator(".maplibregl-canvas");
  await expect(map).toBeVisible();
  await expect(picture(page)).toBeVisible();
  const { x, y, width, height } = (await map.boundingBox())!;
  await page.mouse.move(x + width / 2, y + height / 2);
  await page.mouse.down();
  await page.mouse.move(x + width / 3, y + height / 3);
  await page.mouse.up();
  await expect(picture(page)).toBeHidden();
});

test("dots react under the picture while tiles are on their way", async ({
  page,
}) => {
  const releaseStyle = await holdStyle(page, { tiles: true });
  await page.goto("/?tab=property");
  const tile = page.waitForRequest(/\/planet\//);
  releaseStyle();
  await tile;
  await expect(picture(page)).toBeVisible();
  // The largest clusters are in Europe and the United States, well in view.
  const dot = page
    .locator(".opening-map i")
    .filter({ visible: true, hasText: /\d{3}|k/ })
    .first();
  const { x, y, width, height } = (await dot.boundingBox())!;
  // MapLibre needs a moment to cluster the properties after the tile request.
  await expect(async () => {
    await page.mouse.click(x + width / 2, y + height / 2);
    await expect(picture(page)).toBeHidden({ timeout: 500 });
  }).toPass();
});

test("the picture covers no control", async ({ page }) => {
  const releaseStyle = await holdStyle(page, { tiles: true });
  releaseStyle();
  await page.goto("/?tab=property");
  // Properties outside the view have a button of their own at the edge.
  await expect(page.locator(".map-edge").first()).toBeVisible();
  await expect(picture(page)).toBeVisible();
  // Clicks pass through the picture. Without that, it catches those on
  // everything it covers.
  await page.addStyleTag({
    content: ".opening-map { pointer-events: auto !important }",
  });
  const covered = await page
    .locator(".canvas")
    .locator("button, a, select, input")
    .evaluateAll((controls) =>
      controls
        .filter((control) => {
          const { x, y, width, height } = control.getBoundingClientRect();
          return document
            .elementFromPoint(x + width / 2, y + height / 2)
            ?.closest(".opening-map");
        })
        .map((control) => control.textContent),
    );
  expect(covered).toEqual([]);
});

test("another view removes the picture before the map is complete", async ({
  page,
}) => {
  const releaseStyle = await holdStyle(page, { tiles: true });
  releaseStyle();
  const nav = page.getByRole("navigation", { name: "Mobile" });
  for (const leave of [
    () => page.getByRole("button", { name: "Previous disclosure" }).click(),
    async () => {
      if (await nav.isVisible())
        await nav.getByRole("button", { name: "Properties" }).click();
      await page.locator(".country.row").first().click();
    },
    () => page.getByRole("button", { name: "Satellite" }).click(),
    // The picture would follow the new size, but the map keeps its zoom.
    () => page.setViewportSize({ width: 800, height: 600 }),
  ]) {
    const tile = page.waitForRequest(/\/planet\//);
    await page.goto("/?tab=property");
    await tile;
    await expect(picture(page)).toBeVisible();
    await leave();
    await expect(page.locator(".opening-map")).toHaveCount(0);
  }
});

test("a link to another view neither shows the picture nor loads its land", async ({
  page,
}) => {
  await holdStyle(page);
  const requests: string[] = [];
  page.on("request", (request) => requests.push(request.url()));
  const scripts = gate();
  await page.route("**/_next/static/chunks/*.js", async (route) => {
    await scripts.opened;
    await route.continue();
  });
  await page.goto("/?date=2026-06-30&country=France", {
    waitUntil: "domcontentloaded",
  });
  await expect(page.locator(".opening-map")).toHaveCount(1);
  await expect(picture(page)).toBeHidden();
  scripts.open();
  await expect(page.locator(".opening-map")).toHaveCount(0);
  expect(requests.filter((url) => LAND.test(url))).toEqual([]);
});

test("the picture stays when the connection drops before the land has arrived", async ({
  page,
}) => {
  const releaseStyle = await holdStyle(page, { tiles: true });
  releaseStyle();
  await page.route("**/planet/**", (route) => route.abort());
  const failure = page.waitForEvent("requestfailed");
  await page.goto("/?tab=property");
  await failure;
  // Long enough for MapLibre to come to rest without its tiles.
  await page.waitForTimeout(500);
  await expect(picture(page)).toBeVisible();
  // A flight of 0.9 s to the same view, after which MapLibre rests once more.
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.getByRole("button", { name: "Reset map and filters" }).click();
  await page.waitForTimeout(1200);
  await expect(picture(page)).toBeVisible();
});

test("the picture stays when the map cannot start", async ({ page }) => {
  await page.route("https://tiles.openfreemap.org/**", (route) =>
    route.abort(),
  );
  await page.goto("/?tab=property");
  await expect(page.getByText("Map unavailable")).toBeVisible();
  await expect(picture(page)).toBeVisible();
});
