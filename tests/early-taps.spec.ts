import { expect, test, type Page } from "@playwright/test";

// The picture of the opening map shows every circle while MapLibre is still on
// its way. A tap on one must count. The style has a source whose tiles are
// never answered, so the picture only leaves when the map moves.

/** Hold the map style back until the returned function is called. */
async function holdStyle(page: Page) {
  let release!: () => void;
  const released = new Promise<void>((resolve) => (release = resolve));
  await page.route("https://tiles.openfreemap.org/**", async (route) => {
    const url = route.request().url();
    const headers = { "access-control-allow-origin": "*" };
    if (url.includes("/planet/")) return;
    if (!url.includes("/styles/")) return route.fulfill({ headers, body: "" });
    await released;
    await route.fulfill({
      headers,
      json: {
        version: 8,
        glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
        sources: {
          planet: {
            type: "vector",
            tiles: ["https://tiles.openfreemap.org/planet/{z}/{x}/{y}.pbf"],
          },
        },
        layers: [
          { id: "sea", type: "background" },
          {
            id: "land",
            type: "fill",
            source: "planet",
            "source-layer": "land",
          },
        ],
      },
    });
  });
  return release;
}

/** The middle of the largest circle that nothing covers. */
const largestCircle = (page: Page) =>
  page.evaluate(() => {
    const circles = [...document.querySelectorAll(".opening-map i")]
      .map((circle) => {
        const { x, y, width } = circle.getBoundingClientRect();
        const r = width / 2;
        return { x: x + r, y: y + r, r, n: parseInt(circle.textContent!) };
      })
      .filter(
        ({ x, y, r }) =>
          r && document.elementFromPoint(x, y)?.matches(".canvas, canvas"),
      );
    return circles
      .toSorted((a, b) => b.n - a.n)
      .find((a) =>
        circles.every(
          (b) => a === b || Math.hypot(a.x - b.x, a.y - b.y) > a.r + b.r,
        ),
      )!;
  });

/** A finger on a phone, the mouse elsewhere. */
const tap = (page: Page, { x, y }: { x: number; y: number }, touch: boolean) =>
  touch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y);

test("a circle tapped before the map can answer takes the map there", async ({
  page,
  isMobile,
}) => {
  const releaseStyle = await holdStyle(page);
  await page.goto("/?tab=property");
  await expect(page.locator(".maplibregl-canvas")).toBeVisible();
  const marked = page.locator("[data-tapped]");
  // The sea has nothing to answer.
  const map = (await page.locator(".canvas").boundingBox())!;
  await tap(page, { x: map.x + 5, y: map.y + map.height / 2 }, isMobile);
  await expect(marked).toHaveCount(0);
  const circle = await largestCircle(page);
  await tap(page, circle, isMobile);
  await expect(marked).toHaveText(new RegExp("^" + circle.n));
  releaseStyle();
  await expect(page.locator(".opening-map")).toHaveCount(0);
});

test("a tap that the map answers is not repeated", async ({
  page,
  isMobile,
}) => {
  (await holdStyle(page))();
  await page.goto("/?tab=property");
  await page.waitForRequest(/\/planet\//);
  // MapLibre needs a moment to cluster the properties.
  await page.waitForTimeout(1_000);
  // The answer takes the picture away, mark and all, so watch for the mark.
  await page.evaluate(() => {
    new MutationObserver(() => (document.title = "marked")).observe(
      document.querySelector(".canvas")!,
      { subtree: true, attributeFilter: ["data-tapped"] },
    );
  });
  await tap(page, await largestCircle(page), isMobile);
  await expect(page.locator(".opening-map")).toHaveCount(0);
  expect(await page.title()).not.toBe("marked");
});
